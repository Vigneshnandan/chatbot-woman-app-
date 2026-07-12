import { ServiceUnavailableException } from '@nestjs/common';
import type { ChatConversation } from '@prisma/client';
import { ChatbotService } from './chatbot.service';
import { SafetyFilterResult } from './safety/safety-filter.service';
import type { LlmClientService, LlmResponse } from './llm/llm-client.service';
import type { ChatbotToolsService } from './tools/chatbot-tools.service';
import type { WaterService } from '../water/water.service';
import type { MoodSleepService } from '../mood-sleep/mood-sleep.service';
import { KnowledgeRetrievalService } from './knowledge/knowledge-retrieval.service';
import type { LlmMessage } from './llm/llm-client.service';

type DeepMock<T> = { [K in keyof T]: jest.Mock };

function mockLlm(overrides?: Partial<LlmResponse>): DeepMock<LlmClientService> {
  return {
    getChatResponse: jest.fn().mockResolvedValue({
      text: 'test response',
      modelUsed: 'gpt-5.5',
      latencyMs: 100,
      toolCalls: [],
      ...overrides,
    }),
    streamChatResponse: jest.fn(),
  } as any;
}

function mockService(overrides?: {
  prisma?: Record<string, unknown>;
  config?: Record<string, unknown>;
  safety?: Record<string, unknown>;
  llm?: DeepMock<LlmClientService>;
  tools?: DeepMock<ChatbotToolsService>;
  water?: DeepMock<WaterService>;
  moodSleep?: DeepMock<MoodSleepService>;
  knowledgeRetrieval?: KnowledgeRetrievalService;
}): ChatbotService {
  const defaultPrisma = {
    chatConversation: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    chatMessage: { create: jest.fn() },
    $transaction: jest.fn().mockImplementation((cb: (tx: unknown) => unknown) =>
      cb({
        chatMessage: { create: jest.fn() },
        chatConversation: {
          update: jest.fn().mockResolvedValue({ messages: [] }),
        },
      }),
    ),
  };

  return new ChatbotService(
    (overrides?.prisma ?? defaultPrisma) as any,
    (overrides?.config ?? {
      getOrThrow: jest.fn().mockReturnValue({ enabled: true }),
      get: jest.fn(),
    }) as any,
    { buildSystemPrompt: () => 'test prompt' } as any,
    (overrides?.safety ?? { checkInput: () => SafetyFilterResult.SAFE }) as any,
    (overrides?.llm ?? mockLlm()) as any,
    { record: jest.fn() } as any,
    {
      registerChatbotMetrics: jest.fn(),
      chatbotMessagesTotal: { inc: jest.fn() },
    } as any,
    { connection: { set: jest.fn() } } as any,
    (overrides?.tools ?? { listAvailableTools: jest.fn().mockReturnValue([]) }) as any,
    (overrides?.water ?? {}) as any,
    (overrides?.moodSleep ?? {}) as any,
    (overrides?.knowledgeRetrieval ?? { retrieve: jest.fn().mockResolvedValue([]) }) as any,
  );
}

describe('ChatbotService', () => {
  describe('assertEnabled', () => {
    it('throws the disabled error envelope payload when the feature flag is off', () => {
      const service = mockService({
        config: {
          getOrThrow: jest.fn().mockReturnValue({ enabled: false }),
          get: jest.fn(),
        } as any,
      });

      expect(() => service.assertEnabled()).toThrow(
        ServiceUnavailableException,
      );

      try {
        service.assertEnabled();
      } catch (err) {
        const ex = err as ServiceUnavailableException;
        expect(ex.getStatus()).toBe(503);
        expect(ex.getResponse()).toMatchObject({
          code: 'CHATBOT_DISABLED',
          message: 'The in-app assistant is currently disabled.',
        });
      }
    });

    it('passes when the feature flag is on', () => {
      const service = mockService();
      expect(() => service.assertEnabled()).not.toThrow();
    });
  });

  describe('ownership enforcement', () => {
    it("throws NotFoundException when user B tries to send a message to user A's conversation", async () => {
      const prisma = {
        chatConversation: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn(),
      };

      const service = mockService({ prisma: prisma as any });

      let thrown: any;
      try {
        await service.sendMessage('user-b', 'conv-a-1', { content: 'hello' });
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeDefined();
      expect(thrown.response).toMatchObject({
        code: 'CHAT_CONVERSATION_NOT_FOUND',
      });

      expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'conv-a-1', userId: 'user-b', deletedAt: null },
        }),
      );
    });

    it("returns undefined (no-op) when user B tries to delete user A's conversation", async () => {
      const prisma = {
        chatConversation: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn(),
      };

      const service = mockService({ prisma: prisma as any });

      await expect(
        service.deleteConversation('user-b', 'conv-a-1', {
          ip: '',
          userAgent: '',
        }),
      ).resolves.toBeUndefined();

      expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'conv-a-1', userId: 'user-b', deletedAt: null },
        }),
      );
    });

    it("lists only the calling user's conversations", async () => {
      const now = new Date();
      const userAConvs = [
        {
          id: 'conv-a',
          userId: 'user-a',
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          messages: [],
        },
      ] as unknown as ChatConversation[];
      const prisma = {
        chatConversation: {
          findMany: jest
            .fn()
            .mockImplementation((args: { where: { userId: string } }) =>
              args.where.userId === 'user-a'
                ? Promise.resolve(userAConvs)
                : Promise.resolve([]),
            ),
          create: jest.fn(),
          findFirst: jest.fn(),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn(),
      };

      const service = mockService({ prisma: prisma as any });
      const result = await service.listConversations('user-a');
      expect(result).toHaveLength(1);
      expect(prisma.chatConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-a', deletedAt: null },
        }),
      );
    });
  });

  describe('LLM compliance safeguard', () => {
    it('appends corrective note when LLM claims action completion without a tool call', async () => {
      const capturedAssistantContent: string[] = [];

      const txMock = {
        chatMessage: {
          create: jest.fn().mockImplementation((input: any) => {
            if (input.data?.role === 'assistant') {
              capturedAssistantContent.push(input.data.content);
            }
            return { id: 'new-msg' };
          }),
        },
        chatConversation: {
          update: jest.fn().mockImplementation(() =>
            Promise.resolve({
              id: 'conv-1',
              messages: [
                { role: 'user', content: 'hello', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
                { role: 'assistant', content: capturedAssistantContent[0] ?? '', id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
              ],
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
        },
      };

      function makeUpdateMock(convId: string) {
        return jest.fn().mockImplementation(() =>
          Promise.resolve({
            id: convId,
            title: 'I drank 2000 litres of water',
            messages: [
              { role: 'user', content: 'I drank 2000 litres of water', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
              { role: 'assistant', content: "I've logged 2000ml of water for you! (Note: Nothing has been saved yet. If you'd like me to log this, I'll ask you to confirm first.)", id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );
      }

      const prisma = {
        chatConversation: {
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({
            id: 'conv-1',
            userId: 'user-1',
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
          }),
          findUnique: jest.fn().mockResolvedValue({
            id: 'conv-1',
            messages: [],
          }),
          update: makeUpdateMock('conv-1'),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn().mockImplementation(
          async (cb: (tx: unknown) => unknown) => cb(txMock),
        ),
      };

      const llm = {
        getChatResponse: jest.fn().mockResolvedValue({
          text: "I've logged 2000ml of water for you!",
          modelUsed: 'gpt-5.5',
          latencyMs: 100,
          toolCalls: [],
        }),
        streamChatResponse: jest.fn(),
      };

      const service = mockService({
        prisma: prisma as any,
        llm: llm as any,
        tools: { listAvailableTools: jest.fn().mockReturnValue([]) } as any,
      });

      const result = await service.sendMessage('user-1', 'conv-1', {
        content: 'I drank 2000 litres of water',
      });

      const assistantMsg = result.messages.find((m) => m.role === 'assistant')!;
      expect(assistantMsg.content).toContain('Nothing has been saved yet');
      expect(assistantMsg.proposedAction).toBeUndefined();
    });

    it('passes through clarifying question for implausible value without corrective note or proposedAction', async () => {
      const capturedContent: string[] = [];

      const txMock = {
        chatMessage: {
          create: jest.fn().mockImplementation((input: any) => {
            if (input.data?.role === 'assistant') {
              capturedContent.push(input.data.content);
            }
            return { id: 'new-msg' };
          }),
        },
        chatConversation: {
          update: jest.fn().mockImplementation(() =>
            Promise.resolve({
              id: 'conv-2',
              messages: [
                { role: 'user', content: 'hello', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
                { role: 'assistant', content: capturedContent[0] ?? '', id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
              ],
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
        },
      };

      function makeUpdateMock(convId: string) {
        return jest.fn().mockImplementation(() =>
          Promise.resolve({
            id: convId,
            title: 'I drank 2000 litres of water',
            messages: [
              { role: 'user', content: 'I drank 2000 litres of water', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
              { role: 'assistant', content: capturedContent[0] ?? 'Did you mean 2000ml, not 2000 litres?', id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );
      }

      const prisma = {
        chatConversation: {
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({
            id: 'conv-2',
            userId: 'user-1',
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
          }),
          findUnique: jest.fn().mockResolvedValue({
            id: 'conv-2',
            messages: [],
          }),
          update: makeUpdateMock('conv-2'),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn().mockImplementation(
          async (cb: (tx: unknown) => unknown) => cb(txMock),
        ),
      };

      const llm = {
        getChatResponse: jest.fn().mockResolvedValue({
          text: 'Did you mean 2000ml, not 2000 litres? 2000 litres is far more than a person could drink at once.',
          modelUsed: 'gpt-5.5',
          latencyMs: 100,
          toolCalls: [],
        }),
        streamChatResponse: jest.fn(),
      };

      const service = mockService({
        prisma: prisma as any,
        llm: llm as any,
        tools: { listAvailableTools: jest.fn().mockReturnValue([]) } as any,
      });

      const result = await service.sendMessage('user-1', 'conv-2', {
        content: 'I drank 2000 litres of water',
      });

      const assistantMsg = result.messages.find((m) => m.role === 'assistant')!;
      expect(assistantMsg.content).toContain('Did you mean 2000ml');
      expect(assistantMsg.content).not.toContain('Nothing has been saved yet');
      expect(assistantMsg.proposedAction).toBeUndefined();
    });

    it('passes through LLM response without disclaimer for a water-log request', async () => {
      const capturedContent: string[] = [];

      const txMock = {
        chatMessage: {
          create: jest.fn().mockImplementation((input: any) => {
            if (input.data?.role === 'assistant') capturedContent.push(input.data.content);
            return { id: 'new-msg' };
          }),
        },
        chatConversation: {
          update: jest.fn().mockImplementation(() =>
            Promise.resolve({
              id: 'conv-3',
              messages: [
                { role: 'user', content: 'hello', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
                { role: 'assistant', content: capturedContent[0] ?? '', id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
              ],
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
        },
      };

      function makeUpdateMock(convId: string) {
        return jest.fn().mockImplementation(() =>
          Promise.resolve({
            id: convId,
            title: 'Log 250ml water',
            messages: [
              { role: 'user', content: 'Log 250ml water', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
              { role: 'assistant', content: capturedContent[0] ?? "I can log 250ml of water for you", id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );
      }

      const prisma = {
        chatConversation: {
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({ id: 'conv-3', userId: 'user-1', createdAt: new Date(), updatedAt: new Date(), deletedAt: null }),
          findUnique: jest.fn().mockResolvedValue({ id: 'conv-3', messages: [] }),
          update: makeUpdateMock('conv-3'),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn().mockImplementation(async (cb: any) => cb(txMock)),
      };

      const llm = {
        getChatResponse: jest.fn().mockResolvedValue({
          text: 'I can log 250ml of water for you — just confirm and I\'ll save it.',
          modelUsed: 'gpt-5.5',
          latencyMs: 100,
          toolCalls: [],
        }),
        streamChatResponse: jest.fn(),
      };

      const service = mockService({
        prisma: prisma as any,
        llm: llm as any,
        tools: { listAvailableTools: jest.fn().mockReturnValue([]) } as any,
      });

      const result = await service.sendMessage('user-1', 'conv-3', { content: 'Log 250ml water' });
      const msg = result.messages.find((m) => m.role === 'assistant')!;
      expect(msg.content).toContain('log 250ml');
      expect(msg.content).not.toContain('healthcare professional');
      expect(msg.content).not.toContain('medical advice');
    });

    it('passes through LLM response with disclaimer for a health-guidance question', async () => {
      const disclaimer = 'I am an AI assistant, not a healthcare professional. The information I provide is for informational purposes only and does not constitute medical advice, diagnosis, or treatment. Always consult a qualified healthcare provider with any questions about your health.';
      const llmText = `Spotting refers to light bleeding that can occur between periods. It is often harmless but can sometimes indicate an underlying condition.\n\n${disclaimer}`;

      const capturedContent: string[] = [];

      const txMock = {
        chatMessage: {
          create: jest.fn().mockImplementation((input: any) => {
            if (input.data?.role === 'assistant') capturedContent.push(input.data.content);
            return { id: 'new-msg' };
          }),
        },
        chatConversation: {
          update: jest.fn().mockImplementation(() =>
            Promise.resolve({
              id: 'conv-4',
              messages: [
                { role: 'user', content: 'hello', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
                { role: 'assistant', content: capturedContent[0] ?? '', id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
              ],
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
        },
      };

      function makeUpdateMock(convId: string) {
        return jest.fn().mockImplementation(() =>
          Promise.resolve({
            id: convId,
            title: 'What does spotting mean',
            messages: [
              { role: 'user', content: 'What does spotting mean?', id: 'm1', flagged: false, metadata: null, createdAt: new Date() },
              { role: 'assistant', content: capturedContent[0] ?? llmText, id: 'm2', flagged: false, metadata: null, createdAt: new Date() },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );
      }

      const prisma = {
        chatConversation: {
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({ id: 'conv-4', userId: 'user-1', createdAt: new Date(), updatedAt: new Date(), deletedAt: null }),
          findUnique: jest.fn().mockResolvedValue({ id: 'conv-4', messages: [] }),
          update: makeUpdateMock('conv-4'),
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn().mockImplementation(async (cb: any) => cb(txMock)),
      };

      const llm = {
        getChatResponse: jest.fn().mockResolvedValue({
          text: llmText,
          modelUsed: 'gpt-5.5',
          latencyMs: 100,
          toolCalls: [],
        }),
        streamChatResponse: jest.fn(),
      };

      const service = mockService({
        prisma: prisma as any,
        llm: llm as any,
        tools: { listAvailableTools: jest.fn().mockReturnValue([]) } as any,
      });

      const result = await service.sendMessage('user-1', 'conv-4', { content: 'What does spotting mean?' });
      const msg = result.messages.find((m) => m.role === 'assistant')!;
      expect(msg.content).toContain('Spotting refers to');
      expect(msg.content).toContain('healthcare professional');
      expect(msg.content).toContain('medical advice');
    });
  });

  describe('knowledge base integration', () => {
    let kbService: KnowledgeRetrievalService;

    beforeAll(() => {
      kbService = new KnowledgeRetrievalService();
      kbService.onModuleInit();
    });

    function makeIntegrationTestPrisma(convId: string) {
      const now = new Date();
      const baseConv = {
        id: convId, userId: 'user-1', title: null,
        createdAt: now, updatedAt: now, deletedAt: null,
        messages: [],
      };
      const updateFn = jest.fn().mockResolvedValue(baseConv);

      return {
        chatConversation: {
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(baseConv),
          findUnique: jest.fn().mockResolvedValue({ ...baseConv, messages: [] }),
          update: updateFn,
        },
        chatMessage: { create: jest.fn() },
        $transaction: jest.fn().mockImplementation(
          (cb: (tx: unknown) => unknown) =>
            cb({
              chatMessage: { create: jest.fn() },
              chatConversation: { update: updateFn },
            }),
        ),
      };
    }

    it('injects Water Tracker context for how-to query', async () => {
      const llmSpy = mockLlm();
      const service = mockService({
        llm: llmSpy,
        knowledgeRetrieval: kbService,
        prisma: makeIntegrationTestPrisma('conv-kb-1') as any,
      });

      await service.sendMessage('user-1', 'conv-kb-1', { content: 'how do I set a water reminder' });

      const history: LlmMessage[] = llmSpy.getChatResponse.mock.calls[0][0];
      const contextMsg = history.find(
        (m) => typeof m.content === 'string' && m.content.includes('Relevant app information'),
      );
      expect(contextMsg).toBeDefined();
      expect(contextMsg!.content).toContain('setting-a-daily-water-goal');
    });

    it('injects context mentioning BMI for weight-related query', async () => {
      const llmSpy = mockLlm();
      const service = mockService({
        llm: llmSpy,
        knowledgeRetrieval: kbService,
        prisma: makeIntegrationTestPrisma('conv-kb-2') as any,
      });

      await service.sendMessage('user-1', 'conv-kb-2', { content: 'what does BMI underweight mean' });

      const history: LlmMessage[] = llmSpy.getChatResponse.mock.calls[0][0];
      const contextMsg = history.find(
        (m) => typeof m.content === 'string' && m.content.includes('Relevant app information'),
      );
      expect(contextMsg).toBeDefined();
      expect(contextMsg!.content).toContain('viewing-weight-history');
      expect(contextMsg!.content).toContain('BMI');
    });

    it('injects context for period prediction query', async () => {
      const llmSpy = mockLlm();
      const service = mockService({
        llm: llmSpy,
        knowledgeRetrieval: kbService,
        prisma: makeIntegrationTestPrisma('conv-kb-3') as any,
      });

      await service.sendMessage('user-1', 'conv-kb-3', { content: 'how does period prediction work' });

      const history: LlmMessage[] = llmSpy.getChatResponse.mock.calls[0][0];
      const contextMsg = history.find(
        (m) => typeof m.content === 'string' && m.content.includes('Relevant app information'),
      );
      expect(contextMsg).toBeDefined();
      expect(contextMsg!.content).toContain('phase-predictions');
      expect(contextMsg!.content).toContain('fertile window');
    });

    it('injects context even when LLM chooses a tool call (retrieval runs regardless)', async () => {
      const llmSpy = mockLlm({
        toolCalls: [{ name: 'logWater', arguments: { amountMl: 500 } }],
      });
      const service = mockService({
        llm: llmSpy,
        knowledgeRetrieval: kbService,
        prisma: makeIntegrationTestPrisma('conv-kb-4') as any,
        tools: {
          listAvailableTools: jest.fn().mockReturnValue([
            {
              type: 'function',
              function: { name: 'logWater', description: 'Log water', parameters: {} },
            },
          ]),
        } as any,
      });

      await service.sendMessage('user-1', 'conv-kb-4', { content: 'log 500ml water' });
      const history: LlmMessage[] = llmSpy.getChatResponse.mock.calls[0][0];
      const contextMsg = history.find(
        (m) => typeof m.content === 'string' && m.content.includes('Relevant app information'),
      );
      expect(contextMsg).toBeDefined();
    });

    it('skips context injection when no chunks meet the similarity threshold', async () => {
      const llmSpy = mockLlm();
      const service = mockService({
        llm: llmSpy,
        knowledgeRetrieval: kbService,
        prisma: makeIntegrationTestPrisma('conv-kb-5') as any,
      });

      await service.sendMessage('user-1', 'conv-kb-5', { content: 'quantum physics chemistry biology' });

      const history: LlmMessage[] = llmSpy.getChatResponse.mock.calls[0][0];
      const contextMsg = history.find(
        (m) => typeof m.content === 'string' && m.content.includes('Relevant app information'),
      );
      expect(contextMsg).toBeUndefined();
    });
  });
});
