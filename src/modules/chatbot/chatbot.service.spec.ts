import { ServiceUnavailableException } from '@nestjs/common';
import type { ChatConversation } from '@prisma/client';
import { ChatbotService } from './chatbot.service';
import { SafetyFilterResult } from './safety/safety-filter.service';
import type { LlmClientService, LlmResponse } from './llm/llm-client.service';
import type { ChatbotToolsService } from './tools/chatbot-tools.service';
import type { WaterService } from '../water/water.service';
import type { MoodSleepService } from '../mood-sleep/mood-sleep.service';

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
    (overrides?.tools ?? { getAllTools: jest.fn() }) as any,
    (overrides?.water ?? {}) as any,
    (overrides?.moodSleep ?? {}) as any,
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
});
