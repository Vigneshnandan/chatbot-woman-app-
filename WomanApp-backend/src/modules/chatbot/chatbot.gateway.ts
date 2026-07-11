import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { ChatbotThrottle } from '../../common/decorators/chatbot-throttle.decorator';
import { Server, Socket } from 'socket.io';
import { TokenService } from '../auth/token.service';
import {
  SafetyFilterService,
  SafetyFilterResult,
} from './safety/safety-filter.service';
import {
  PromptBuilderService,
  PROMPT_VERSION,
} from './prompt/prompt-builder.service';
import { LlmClientService, type LlmMessage } from './llm/llm-client.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MetricsService } from '../../infra/metrics/metrics.service';

interface AuthenticatedSocket extends Socket {
  userId: string;
  userEmail: string;
  userRoles: string[];
}

interface SendMessagePayload {
  conversationId: string;
  content: string;
}

const CRISIS_RESPONSE =
  'If you are having thoughts of harming yourself or are in crisis, please reach out for support right away. Contact a crisis helpline in your region (e.g., 988 in the US, 111 in the UK, or your local emergency services) or go to the nearest emergency room. You matter, and help is available.';

const MEDICAL_REDIRECT_RESPONSE =
  'I am not able to provide medication guidance or dosing recommendations. Please consult your healthcare provider or pharmacist for advice about medication use, dosage, and any changes to your treatment plan.';

const BLOCK_RESPONSE =
  'I am designed to help with app how-to questions and general wellness information. Let me know if you need assistance with a specific app feature or have a general wellness question.';

@WebSocketGateway({
  namespace: '/ws/chatbot',
  cors: { origin: '*', credentials: true },
})
export class ChatbotGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(ChatbotGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly safety: SafetyFilterService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly llm: LlmClientService,
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {
    this.metrics.registerChatbotMetrics();
  }

  async handleConnection(socket: Socket): Promise<void> {
    try {
      const token =
        (socket.handshake.auth?.token as string) ||
        this.extractBearerToken(
          socket.handshake.headers.authorization as string,
        );

      if (!token) {
        this.logger.warn('WS connection rejected: missing token');
        socket.disconnect();
        return;
      }

      const payload = this.tokens.verifyAccessToken(token);
      (socket as AuthenticatedSocket).userId = payload.sub;
      (socket as AuthenticatedSocket).userEmail = payload.email;
      (socket as AuthenticatedSocket).userRoles = payload.roles;

      this.logger.debug(`WS client connected: user ${payload.sub}`);
    } catch {
      this.logger.warn('WS connection rejected: invalid token');
      socket.disconnect();
    }
  }

  handleDisconnect(socket: Socket): void {
    const authed = socket as AuthenticatedSocket;
    if (authed.userId) {
      this.logger.debug(`WS client disconnected: user ${authed.userId}`);
    }
  }

  @SubscribeMessage('sendMessage')
  @ChatbotThrottle()
  async handleSendMessage(
    socket: Socket,
    payload: SendMessagePayload,
  ): Promise<void> {
    const authed = socket as AuthenticatedSocket;
    if (!authed.userId) {
      socket.emit('error', {
        code: 'UNAUTHORIZED',
        message: 'Not authenticated.',
      });
      return;
    }

    const { conversationId, content } = payload;

    // Verify ownership
    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, userId: authed.userId, deletedAt: null },
    });
    if (!conversation) {
      socket.emit('error', {
        code: 'CHAT_CONVERSATION_NOT_FOUND',
        message: 'Conversation not found.',
      });
      return;
    }

    // Safety filter — runs BEFORE any LLM call
    const safetyResult = this.safety.checkInput(content);

    await this.prisma.chatMessage.create({
      data: {
        conversationId,
        role: 'user',
        content,
        flagged: safetyResult !== SafetyFilterResult.SAFE,
      },
    });
    this.metrics.chatbotMessagesTotal.inc({ role: 'user' });

    // CRISIS, MEDICAL_REDIRECT, BLOCK: short-circuit, no LLM call
    if (safetyResult === SafetyFilterResult.CRISIS) {
      await this.emitAssistantResponse(
        socket,
        conversationId,
        CRISIS_RESPONSE,
        {
          provider: 'safety_filter',
          model: 'safety_filter_crisis',
          degraded: true,
          safetyResult,
        },
      );
      return;
    }

    if (safetyResult === SafetyFilterResult.MEDICAL_REDIRECT) {
      await this.emitAssistantResponse(
        socket,
        conversationId,
        MEDICAL_REDIRECT_RESPONSE,
        {
          provider: 'safety_filter',
          model: 'safety_filter_medical_redirect',
          degraded: true,
          safetyResult,
        },
      );
      return;
    }

    if (safetyResult === SafetyFilterResult.BLOCK) {
      await this.emitAssistantResponse(socket, conversationId, BLOCK_RESPONSE, {
        provider: 'safety_filter',
        model: 'safety_filter_blocked',
        degraded: true,
        safetyResult,
      });
      return;
    }

    // SAFE: build message history and stream
    const history = await this.buildMessageHistory(conversationId, content);
    let fullText = '';
    const toolCallEmitted = false;

    try {
      for await (const chunk of this.llm.streamChatResponse(history)) {
        if (toolCallEmitted) {
          break;
        }
        fullText += chunk;
        socket.emit('chatbot:token', { text: chunk });
      }

      if (!toolCallEmitted) {
        socket.emit('chatbot:done', { conversationId });
        await this.prisma.chatMessage.create({
          data: {
            conversationId,
            role: 'assistant',
            content: fullText,
            flagged: false,
            metadata: {
              provider: 'langchain',
              model: 'streamed',
              degraded: false,
              promptVersion: PROMPT_VERSION,
            } as any,
          },
        });
        this.metrics.chatbotMessagesTotal.inc({ role: 'assistant' });
      }
    } catch (err) {
      this.logger.error(
        `Stream error for user ${authed.userId}: ${(err as Error).message}`,
      );
      socket.emit('error', {
        code: 'LLM_ERROR',
        message: 'Failed to generate response.',
      });
    }
  }

  private async emitAssistantResponse(
    socket: Socket,
    conversationId: string,
    content: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    socket.emit('chatbot:token', { text: content });
    socket.emit('chatbot:done', { conversationId });

    await this.prisma.chatMessage.create({
      data: {
        conversationId,
        role: 'assistant',
        content,
        flagged: true,
        metadata: { ...metadata, promptVersion: PROMPT_VERSION } as any,
      },
    });
    this.metrics.chatbotMessagesTotal.inc({ role: 'assistant' });
  }

  private async buildMessageHistory(
    conversationId: string,
    newContent: string,
  ): Promise<LlmMessage[]> {
    const conv = await this.prisma.chatConversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 50,
        },
      },
    });

    return [
      { role: 'system', content: this.promptBuilder.buildSystemPrompt() },
      ...(conv?.messages ?? []).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user', content: newContent },
    ];
  }

  private extractBearerToken(header?: string): string | undefined {
    if (!header?.startsWith('Bearer ')) {
      return undefined;
    }
    return header.slice('Bearer '.length).trim() || undefined;
  }
}
