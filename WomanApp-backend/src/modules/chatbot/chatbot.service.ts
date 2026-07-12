import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChatConversation, ChatMessage, Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { AuditLogService } from '../../infra/audit/audit-log.service';
import { MetricsService } from '../../infra/metrics/metrics.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import { WaterService } from '../water/water.service';
import { MoodSleepService } from '../mood-sleep/mood-sleep.service';
import type { RequestContext } from '../auth/auth.utils';
import { CreateConversationDto } from './dto/create-conversation.dto';
import {
  ChatConversationResponseDto,
  ConfirmActionResponseDto,
  ProposedActionDto,
} from './dto/message-response.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import { LlmClientService, type LlmMessage } from './llm/llm-client.service';
import {
  PromptBuilderService,
  PROMPT_VERSION,
} from './prompt/prompt-builder.service';
import {
  SafetyFilterService,
  SafetyFilterResult,
} from './safety/safety-filter.service';
import {
  ChatbotToolsService,
  type ToolName,
} from './tools/chatbot-tools.service';
import { KnowledgeRetrievalService } from './knowledge/knowledge-retrieval.service';

type ConversationWithMessages = ChatConversation & { messages: ChatMessage[] };

const CHAT_CACHE_TTL = 86_400;

const ACTION_CLAIM_RE = /\bI(?:'ve| have)? (?:logged|saved|recorded|added|tracked|noted)\b/i;

const CRISIS_RESPONSE =
  'If you are having thoughts of harming yourself or are in crisis, please reach out for support right away. Contact a crisis helpline in your region (e.g., 988 in the US, 111 in the UK, or your local emergency services) or go to the nearest emergency room. You matter, and help is available.';

const MEDICAL_REDIRECT_RESPONSE =
  'I am not able to provide medication guidance or dosing recommendations. Please consult your healthcare provider or pharmacist for advice about medication use, dosage, and any changes to your treatment plan.';

const BLOCK_RESPONSE =
  'I am designed to help with app how-to questions and general wellness information. Let me know if you need assistance with a specific app feature or have a general wellness question.';

@Injectable()
export class ChatbotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly safety: SafetyFilterService,
    private readonly llm: LlmClientService,
    private readonly audit: AuditLogService,
    private readonly metrics: MetricsService,
    private readonly redis: RedisService,
    private readonly tools: ChatbotToolsService,
    private readonly water: WaterService,
    private readonly moodSleep: MoodSleepService,
    private readonly knowledgeRetrieval: KnowledgeRetrievalService,
  ) {
    this.metrics.registerChatbotMetrics();
  }

  private readonly logger = new Logger(ChatbotService.name);

  assertEnabled(): void {
    const chatbot = this.config.getOrThrow<{ enabled: boolean }>('chatbot');
    if (!chatbot.enabled) {
      throw new ServiceUnavailableException({
        code: 'CHATBOT_DISABLED',
        message: 'The in-app assistant is currently disabled.',
      });
    }
  }

  async createConversation(
    userId: string,
    dto: CreateConversationDto,
  ): Promise<ChatConversationResponseDto> {
    this.assertEnabled();

    let safetyResult: SafetyFilterResult = SafetyFilterResult.SAFE;
    if (dto.initialMessage) {
      safetyResult = this.safety.checkInput(dto.initialMessage);
    }

    const conversation = await this.prisma.chatConversation.create({
      data: {
        userId,
        messages: dto.initialMessage
          ? {
              create: {
                role: 'user',
                content: dto.initialMessage,
                flagged: safetyResult !== SafetyFilterResult.SAFE,
                metadata:
                  safetyResult !== SafetyFilterResult.SAFE
                    ? ({
                        safetyResult,
                      } satisfies Prisma.InputJsonObject)
                    : undefined,
              },
            }
          : undefined,
      },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });

    await this.cacheConversationTouch(userId);
    return this.mapConversation(conversation);
  }

  async listConversations(
    userId: string,
  ): Promise<ChatConversationResponseDto[]> {
    this.assertEnabled();

    const conversations = await this.prisma.chatConversation.findMany({
      where: { userId, deletedAt: null },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
    return conversations.map((conversation) =>
      this.mapConversation(conversation),
    );
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    dto: UpdateConversationDto,
  ): Promise<ChatConversationResponseDto> {
    this.assertEnabled();

    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, userId, deletedAt: null },
    });
    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation not found.',
      });
    }

    const updated = await this.prisma.chatConversation.update({
      where: { id: conversationId },
      data: { title: dto.title },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });

    return this.mapConversation(updated);
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    dto: SendMessageDto,
  ): Promise<ChatConversationResponseDto> {
    this.assertEnabled();

    await this.findOwnedConversation(userId, conversationId);
    const safetyResult = this.safety.checkInput(dto.content);

    let assistantContent: string;
    let assistantProvider = 'local_stub';
    let assistantModel = 'safety_filter';
    let assistantDegraded = true;
    let proposedActionRaw: ProposedActionDto | null = null;

    switch (safetyResult) {
      case SafetyFilterResult.CRISIS:
        assistantContent = CRISIS_RESPONSE;
        assistantProvider = 'safety_filter';
        assistantModel = 'safety_filter_crisis';
        break;
      case SafetyFilterResult.MEDICAL_REDIRECT:
        assistantContent = MEDICAL_REDIRECT_RESPONSE;
        assistantProvider = 'safety_filter';
        assistantModel = 'safety_filter_medical_redirect';
        break;
      case SafetyFilterResult.BLOCK:
        assistantContent = BLOCK_RESPONSE;
        assistantProvider = 'safety_filter';
        assistantModel = 'safety_filter_blocked';
        break;
      default: {
        let messages = await this.getCachedMessages(conversationId);
        if (!messages) {
          const conversation = await this.prisma.chatConversation.findUnique({
            where: { id: conversationId },
            include: {
              messages: {
                orderBy: { createdAt: 'asc' },
                take: 50,
              },
            },
          });
          messages = conversation?.messages ?? [];
          await this.cacheMessages(conversationId, messages);
        }

        const contextChunks = await this.knowledgeRetrieval.retrieve(dto.content);

        const history: LlmMessage[] = [
          { role: 'system', content: this.promptBuilder.buildSystemPrompt() },
        ];

        if (contextChunks.length > 0) {
          const contextBlock = contextChunks
            .map((c) => `- ${c.heading}: ${c.content}`)
            .join('\n');
          history.push({
            role: 'system',
            content: `Relevant app information:\n---\n${contextBlock}\n---\n\nUse the above information to answer accurately if relevant. If the user's question isn't covered by this information, answer using your general knowledge but do not contradict anything stated above.`,
          });
        }

        history.push(
          ...messages.map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          })),
          { role: 'user', content: dto.content },
        );

        const toolSchemas = this.tools.listAvailableTools();
        const response = await this.llm.getChatResponse(history, toolSchemas);

        const toolCalls = response.toolCalls;
        if (toolCalls.length > 0) {
          const tool = toolCalls[0];
          const args = this.fillMissingArgs(tool.name as ToolName, tool.arguments, dto.content);
          proposedActionRaw = {
            actionId: `${tool.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            toolName: tool.name,
            arguments: args,
            summary: this.buildActionSummary(tool.name as ToolName, args),
          };
          assistantContent =
            response.text ||
            `I can help with that. Would you like me to ${proposedActionRaw.summary}?`;
          assistantProvider = response.modelUsed;
          assistantModel = response.modelUsed;
          assistantDegraded = false;
        } else {
          assistantContent = response.text;
          assistantProvider = response.modelUsed;
          assistantModel = response.modelUsed;
          assistantDegraded = false;
          if (ACTION_CLAIM_RE.test(assistantContent)) {
            this.logger.warn(
              `[PROMPT_COMPLIANCE] LLM claimed action completion without tool call: "${assistantContent.slice(0, 120)}"`,
            );
            assistantContent +=
              ' (Note: Nothing has been saved yet. If you\'d like me to log this, I\'ll ask you to confirm first.)';
          }
        }
      }
    }

    const conversation = await this.prisma.$transaction(async (tx) => {
      await tx.chatMessage.create({
        data: {
          conversationId,
          role: 'user',
          content: dto.content,
          flagged: safetyResult !== SafetyFilterResult.SAFE,
          metadata:
            safetyResult !== SafetyFilterResult.SAFE
              ? ({
                  safetyResult,
                } satisfies Prisma.InputJsonObject)
              : undefined,
        },
      });

      const assistantMetadata: Record<string, unknown> = {
        provider: assistantProvider,
        model: assistantModel,
        degraded: assistantDegraded,
        promptVersion: PROMPT_VERSION,
      };
      if (safetyResult !== SafetyFilterResult.SAFE) {
        assistantMetadata.safetyResult = safetyResult;
      }
      if (proposedActionRaw) {
        assistantMetadata.proposedAction = proposedActionRaw;
      }

      await tx.chatMessage.create({
        data: {
          conversationId,
          role: 'assistant',
          content: assistantContent,
          flagged: safetyResult !== SafetyFilterResult.SAFE,
          metadata: assistantMetadata as unknown as Prisma.InputJsonObject,
        },
      });

      return tx.chatConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
    });

    this.metrics.chatbotMessagesTotal.inc({ role: 'user' });
    this.metrics.chatbotMessagesTotal.inc({ role: 'assistant' });
    await this.invalidateMessageCache(conversationId);
    await this.cacheConversationTouch(userId);

    if (!conversation.title) {
      const title = this.generateTitle(conversation.messages);
      if (title) {
        const updated = await this.prisma.chatConversation.update({
          where: { id: conversationId },
          data: { title },
          include: { messages: { orderBy: { createdAt: 'asc' } } },
        });
        return this.mapConversation(updated);
      }
    }

    return this.mapConversation(conversation);
  }

  async regenerateLastMessage(
    userId: string,
    conversationId: string,
  ): Promise<ChatConversationResponseDto> {
    this.assertEnabled();

    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, userId, deletedAt: null },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 50,
        },
      },
    });
    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation not found.',
      });
    }

    const messages = conversation.messages;
    const lastAssistantIndex = messages
      .slice()
      .reverse()
      .findIndex((m) => m.role === 'assistant');
    if (lastAssistantIndex === -1) {
      throw new NotFoundException({
        code: 'NO_ASSISTANT_MESSAGE',
        message: 'No assistant message to regenerate.',
      });
    }

    const lastAssistantMsg = messages[messages.length - 1 - lastAssistantIndex];
    const historyMessages = messages.filter(
      (m) => m.id !== lastAssistantMsg.id,
    );

    const lastUserMessage = historyMessages
      .slice()
      .reverse()
      .find((m) => m.role === 'user');

    let assistantContent: string;
    let assistantProvider = 'regeneration';
    let assistantModel = 'regeneration';
    let assistantDegraded = true;
    let proposedActionRaw: ProposedActionDto | null = null;

    const contextChunks = lastUserMessage?.content
      ? await this.knowledgeRetrieval.retrieve(lastUserMessage.content)
      : [];

    const history: LlmMessage[] = [
      { role: 'system', content: this.promptBuilder.buildSystemPrompt() },
    ];

    if (contextChunks.length > 0) {
      const contextBlock = contextChunks
        .map((c) => `- ${c.heading}: ${c.content}`)
        .join('\n');
      history.push({
        role: 'system',
        content: `Relevant app information:\n---\n${contextBlock}\n---\n\nUse the above information to answer accurately if relevant. If the user's question isn't covered by this information, answer using your general knowledge but do not contradict anything stated above.`,
      });
    }

    history.push(
      ...historyMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    );

    const toolSchemas = this.tools.listAvailableTools();
    const response = await this.llm.getChatResponse(history, toolSchemas);

    const toolCalls = response.toolCalls;
    if (toolCalls.length > 0) {
      const tool = toolCalls[0];
      const args = this.fillMissingArgs(
        tool.name as ToolName,
        tool.arguments,
        lastUserMessage?.content ?? '',
      );
      proposedActionRaw = {
        actionId: `${tool.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        toolName: tool.name,
        arguments: args,
        summary: this.buildActionSummary(tool.name as ToolName, args),
      };
      assistantContent =
        response.text ||
        `I can help with that. Would you like me to ${proposedActionRaw.summary}?`;
      assistantProvider = response.modelUsed;
      assistantModel = response.modelUsed;
      assistantDegraded = false;
    } else {
      assistantContent = response.text;
      assistantProvider = response.modelUsed;
      assistantModel = response.modelUsed;
      assistantDegraded = false;
      if (ACTION_CLAIM_RE.test(assistantContent)) {
        this.logger.warn(
          `[PROMPT_COMPLIANCE] LLM claimed action completion without tool call during regeneration: "${assistantContent.slice(0, 120)}"`,
        );
        assistantContent +=
          ' (Note: Nothing has been saved yet. If you\'d like me to log this, I\'ll ask you to confirm first.)';
      }
    }

    const updatedConversation = await this.prisma.$transaction(async (tx) => {
      await tx.chatMessage.delete({
        where: { id: lastAssistantMsg.id },
      });

      await tx.chatMessage.create({
        data: {
          conversationId,
          role: 'assistant',
          content: assistantContent,
          flagged: false,
          metadata: {
            provider: assistantProvider,
            model: assistantModel,
            degraded: assistantDegraded,
            promptVersion: PROMPT_VERSION,
            ...(proposedActionRaw
              ? { proposedAction: proposedActionRaw }
              : {}),
          } as unknown as Prisma.InputJsonObject,
        },
      });

      return tx.chatConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
    });

    this.metrics.chatbotMessagesTotal.inc({ role: 'assistant' });
    await this.invalidateMessageCache(conversationId);
    await this.cacheConversationTouch(userId);

    return this.mapConversation(updatedConversation);
  }

  async flagMessage(
    userId: string,
    messageId: string,
  ): Promise<{ flagged: boolean; messageId: string }> {
    this.assertEnabled();

    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    });
    if (!message || message.conversation.userId !== userId) {
      throw new NotFoundException({
        code: 'MESSAGE_NOT_FOUND',
        message: 'Message not found.',
      });
    }

    await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { flagged: true },
    });

    return { flagged: true, messageId };
  }

  async confirmAction(
    userId: string,
    messageId: string,
    context: RequestContext,
  ): Promise<ConfirmActionResponseDto> {
    this.assertEnabled();

    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    });
    if (!message || message.conversation.userId !== userId) {
      throw new NotFoundException({
        code: 'MESSAGE_NOT_FOUND',
        message: 'Message not found.',
      });
    }
    if (message.role !== 'assistant') {
      throw new NotFoundException({
        code: 'NOT_ASSISTANT_MESSAGE',
        message: 'Only assistant messages can have actions confirmed.',
      });
    }

    const meta = message.metadata as Record<string, unknown> | null;
    const proposedAction = meta?.proposedAction as ProposedActionDto | null;
    if (!proposedAction) {
      throw new NotFoundException({
        code: 'NO_PROPOSED_ACTION',
        message: 'This message has no proposed action.',
      });
    }

    const result = await this.executeToolAction(
      userId,
      proposedAction.toolName as ToolName,
      proposedAction.arguments,
    );

    await this.audit.record({
      userId,
      action: 'chatbot_action_confirmed',
      ipAddress: context.ip,
      userAgent: context.userAgent,
      metadata: {
        actionId: proposedAction.actionId,
        toolName: proposedAction.toolName,
        messageId,
      } satisfies Prisma.InputJsonObject,
    });

    return {
      actionId: proposedAction.actionId,
      toolName: proposedAction.toolName,
      status: 'confirmed',
      result,
    };
  }

  async rejectAction(
    userId: string,
    messageId: string,
    context: RequestContext,
  ): Promise<ConfirmActionResponseDto> {
    this.assertEnabled();

    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    });
    if (!message || message.conversation.userId !== userId) {
      throw new NotFoundException({
        code: 'MESSAGE_NOT_FOUND',
        message: 'Message not found.',
      });
    }
    if (message.role !== 'assistant') {
      throw new NotFoundException({
        code: 'NOT_ASSISTANT_MESSAGE',
        message: 'Only assistant messages can have actions rejected.',
      });
    }

    const meta = message.metadata as Record<string, unknown> | null;
    const proposedAction = meta?.proposedAction as ProposedActionDto | null;
    if (!proposedAction) {
      throw new NotFoundException({
        code: 'NO_PROPOSED_ACTION',
        message: 'This message has no proposed action.',
      });
    }

    await this.audit.record({
      userId,
      action: 'chatbot_action_rejected',
      ipAddress: context.ip,
      userAgent: context.userAgent,
      metadata: {
        actionId: proposedAction.actionId,
        toolName: proposedAction.toolName,
        messageId,
      } satisfies Prisma.InputJsonObject,
    });

    return {
      actionId: proposedAction.actionId,
      toolName: proposedAction.toolName,
      status: 'rejected',
    };
  }

  async deleteConversation(
    userId: string,
    conversationId: string,
    context: RequestContext,
  ): Promise<void> {
    this.assertEnabled();

    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!conversation) {
      return;
    }

    await this.prisma.chatConversation.update({
      where: { id: conversationId },
      data: { deletedAt: new Date() },
    });
    await this.invalidateMessageCache(conversationId);
    await this.audit.record({
      userId,
      action: 'chatbot_conversation_deleted',
      ipAddress: context.ip,
      userAgent: context.userAgent,
      metadata: { conversationId },
    });
    await this.cacheConversationTouch(userId);
  }

  private async executeToolAction(
    userId: string,
    toolName: ToolName,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    switch (toolName) {
      case 'logWater': {
        const dto = {
          amountMl: args.amountMl as number,
          occurredAt: (args.occurredAt as string) ?? undefined,
          clientGeneratedId: crypto.randomUUID(),
        };
        return this.water.logWater(userId, dto as any);
      }
      case 'logMood': {
        const dto = {
          score: args.moodScore as number,
          tags: (args.tags as string[]) ?? undefined,
          occurredAt: new Date().toISOString(),
          clientGeneratedId: crypto.randomUUID(),
        };
        return this.moodSleep.logMood(userId, dto as any);
      }
      case 'logSymptom': {
        const dto = {
          tags: args.tags as string[],
          occurredAt: (args.occurredAt as string) ?? undefined,
          clientGeneratedId: crypto.randomUUID(),
        };
        return this.moodSleep.logSymptom(userId, dto);
      }
      default:
        throw new NotFoundException({
          code: 'UNKNOWN_TOOL',
          message: `Unknown tool: ${toolName}`,
        });
    }
  }

  private fillMissingArgs(
    toolName: ToolName,
    args: Record<string, unknown>,
    userMessage: string,
  ): Record<string, unknown> {
    const result = { ...args };
    switch (toolName) {
      case 'logWater':
        if (!result.amountMl) {
          const mlMatch = userMessage.match(/(\d+)\s*ml/i);
          const lMatch = userMessage.match(/(\d+(?:\.\d+)?)\s*l(?:itre|iters|tr)?\b/i);
          const glassMatch = /\b(glass|cup|glasses|cups)\b/i.test(userMessage);
          if (mlMatch) {
            result.amountMl = parseInt(mlMatch[1], 10);
          } else if (lMatch) {
            result.amountMl = Math.round(parseFloat(lMatch[1]) * 1000);
          } else if (glassMatch) {
            result.amountMl = 250;
          }
        }
        break;
      case 'logMood':
        if ((!result.moodScore || result.moodScore === 0) && !result.tags) {
          const happyWords = /\b(great|good|happy|amazing|wonderful|fantastic|excellent|awesome)\b/i;
          const badWords = /\b(bad|terrible|awful|horrible|sad|depressed|down)\b/i;
          const neutralWords = /\b(okay|ok|fine|neutral|alright)\b/i;
          if (happyWords.test(userMessage)) result.moodScore = 4;
          else if (badWords.test(userMessage)) result.moodScore = 2;
          else if (neutralWords.test(userMessage)) result.moodScore = 3;
        }
        break;
      case 'logSymptom':
        if (!result.tags || (result.tags as unknown[]).length === 0) {
          const symptomMap: Record<string, string[]> = {
            headache: ['headache', 'head ache', 'head pain', 'migraine'],
            cramps: ['cramps', 'cramping', 'stomach pain', 'abdominal pain'],
            bloating: ['bloated', 'bloating', 'gas'],
            fatigue: ['tired', 'fatigue', 'exhausted', 'no energy', 'sleepy'],
            nausea: ['nausea', 'nauseous', 'sick', 'vomit'],
            backache: ['back ache', 'back pain', 'backache'],
            mood_swings: ['mood swing', 'irritable', 'emotional'],
            acne: ['acne', 'pimple', 'breakout', 'spot'],
            insomnia: ['insomnia', 'can\'t sleep', 'sleepless'],
          };
          const matched: string[] = [];
          for (const [symptom, patterns] of Object.entries(symptomMap)) {
            if (patterns.some(p => new RegExp(p, 'i').test(userMessage))) {
              matched.push(symptom);
            }
          }
          if (matched.length > 0) {
            result.tags = matched.slice(0, 12);
          }
        }
        break;
    }
    return result;
  }

  private buildActionSummary(
    toolName: ToolName,
    args: Record<string, unknown>,
  ): string {
    switch (toolName) {
      case 'logWater':
        return `log ${args.amountMl ?? '?'}ml of water`;
      case 'logMood':
        return `log a mood of ${args.moodScore}/5${args.tags ? ` (${(args.tags as string[]).join(', ')})` : ''}`;
      case 'logSymptom':
        return `log symptom: ${(args.tags as string[]).join(', ')}`;
      default:
        return `execute ${toolName}`;
    }
  }

  private async findOwnedConversation(
    userId: string,
    conversationId: string,
  ): Promise<ChatConversation> {
    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, userId, deletedAt: null },
    });
    if (!conversation) {
      throw new NotFoundException({
        code: 'CHAT_CONVERSATION_NOT_FOUND',
        message: 'Chat conversation not found.',
      });
    }
    return conversation;
  }

  private async cacheConversationTouch(userId: string): Promise<void> {
    try {
      await this.redis.connection.set(
        `chatbot:last-active:${userId}`,
        new Date().toISOString(),
        'EX',
        86_400,
      );
    } catch {
      // Redis is a performance hint here; Postgres remains the source of truth.
    }
  }

  private messageCacheKey(conversationId: string): string {
    return `chatbot:conversation:${conversationId}:messages`;
  }

  private async getCachedMessages(
    conversationId: string,
  ): Promise<ChatMessage[] | null> {
    try {
      const raw = await this.redis.connection.get(
        this.messageCacheKey(conversationId),
      );
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>[];
      return parsed.map(
        (item) =>
          ({
            ...item,
            createdAt: new Date(item.createdAt as string),
          }) as unknown as ChatMessage,
      );
    } catch {
      return null;
    }
  }

  private async cacheMessages(
    conversationId: string,
    messages: ChatMessage[],
  ): Promise<void> {
    try {
      const last10 = messages.slice(-10);
      await this.redis.connection.set(
        this.messageCacheKey(conversationId),
        JSON.stringify(last10),
        'EX',
        CHAT_CACHE_TTL,
      );
    } catch {
      // Non-critical; Postgres is the source of truth.
    }
  }

  private async invalidateMessageCache(
    conversationId: string,
  ): Promise<void> {
    try {
      await this.redis.connection.del(this.messageCacheKey(conversationId));
    } catch {
      // Non-critical.
    }
  }

  private generateTitle(messages: ChatMessage[]): string | null {
    const firstUserMsg = messages.find((m) => m.role === 'user');
    if (!firstUserMsg) return null;
    const text = firstUserMsg.content.replace(/\s+/g, ' ').trim();
    if (text.length <= 3) return null;
    if (text.length <= 40) return text;
    const truncated = text.slice(0, 40);
    const lastSpace = truncated.lastIndexOf(' ');
    return lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated;
  }

  private mapConversation(
    conversation: ConversationWithMessages,
  ): ChatConversationResponseDto {
    return {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
      messages: conversation.messages.map((message) =>
        this.mapMessage(message),
      ),
    };
  }

  private mapMessage(message: ChatMessage): import('./dto/message-response.dto').ChatMessageResponseDto {
    const meta = message.metadata as Record<string, unknown> | null;
    const proposedAction = meta?.proposedAction
      ? (meta.proposedAction as ProposedActionDto)
      : undefined;
    return {
      id: message.id,
      role: message.role,
      content: message.content,
      flagged: message.flagged,
      metadata: message.metadata,
      proposedAction,
      createdAt: message.createdAt.toISOString(),
    };
  }
}
