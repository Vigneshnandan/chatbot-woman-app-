import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import {
  HumanMessage,
  SystemMessage,
  AIMessage,
  type BaseMessage,
  type AIMessageChunk,
} from '@langchain/core/messages';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export interface LlmMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface LlmToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmResponse {
  text: string;
  toolCalls: LlmToolCall[];
  modelUsed: string;
  latencyMs: number;
}

@Injectable()
export class LlmClientService {
  private readonly logger = new Logger(LlmClientService.name);

  constructor(private readonly config: ConfigService) {}

  async getChatResponse(
    messages: LlmMessage[],
    tools?: LlmTool[],
  ): Promise<LlmResponse> {
    const start = performance.now();
    const langChainMessages: BaseMessage[] = this.toLangChainMessages(messages);

    const primary = this.buildPrimaryModel();
    const fallback = this.buildFallbackModel();

    let resultText: string;
    let parsedToolCalls: LlmToolCall[] = [];
    let selectedModel: string;

    try {
      const model = tools?.length
        ? (primary.bindTools(tools) as typeof primary)
        : primary;
      const result = (await model.invoke(
        langChainMessages as any,
      )) as any;
      resultText =
        typeof result.content === 'string'
          ? result.content
          : JSON.stringify(result.content);
      parsedToolCalls = this.extractToolCalls(result);
      selectedModel = this.config.get('chatbot.primaryModel') as string;
    } catch (primaryErr) {
      this.logger.warn(
        `Primary model (Groq) failed: ${(primaryErr as Error).message}. Trying fallback.`,
      );
      try {
        const model = tools?.length
        ? (fallback.bindTools(tools) as typeof fallback)
          : fallback;
        const result = (await model.invoke(
          langChainMessages as any,
        )) as any;
        resultText =
          typeof result.content === 'string'
            ? result.content
            : JSON.stringify(result.content);
        parsedToolCalls = this.extractToolCalls(result);
        selectedModel = this.config.get('chatbot.fallbackModel') as string;
      } catch (fallbackErr) {
        this.logger.error(
          `Fallback model also failed: ${(fallbackErr as Error).message}.`,
        );
        throw fallbackErr;
      }
    }

    const latencyMs = Math.round(performance.now() - start);

    return {
      text: resultText,
      toolCalls: parsedToolCalls,
      modelUsed: selectedModel,
      latencyMs,
    };
  }

  async *streamChatResponse(
    messages: LlmMessage[],
    _tools?: LlmTool[],
    _onToolCall?: (toolCall: LlmToolCall) => void,
  ): AsyncGenerator<string> {
    const langChainMessages: BaseMessage[] = this.toLangChainMessages(messages);

    let streamIterable: AsyncIterable<AIMessageChunk>;

    try {
      const primary = this.buildPrimaryModel({ streaming: true });
      streamIterable = (await primary.stream(
        langChainMessages as any,
      )) as unknown as AsyncIterable<AIMessageChunk>;
    } catch {
      try {
        const fallback = this.buildFallbackModel({ streaming: true });
        streamIterable = (await fallback.stream(
          langChainMessages as any,
        )) as unknown as AsyncIterable<AIMessageChunk>;
      } catch {
        throw new Error(
          'Both primary (Groq) and fallback LLM models failed for streaming.',
        );
      }
    }

    for await (const chunk of streamIterable) {
      const text = typeof chunk.content === 'string' ? chunk.content : '';
      if (text) {
        yield text;
      }
    }
  }

  private buildPrimaryModel(opts?: { streaming?: boolean }): ChatOpenAI {
    const apiKey = this.config.get('chatbot.groqApiKey') as string;
    const modelName = this.config.get('chatbot.primaryModel') as string;
    return new ChatOpenAI({
      modelName,
      apiKey,
      temperature: 0.3,
      maxTokens: 2_048,
      streaming: opts?.streaming ?? false,
      configuration: { baseURL: GROQ_BASE_URL },
    });
  }

  private buildFallbackModel(opts?: {
    streaming?: boolean;
  }): ChatGoogleGenerativeAI {
    const apiKey = this.config.get('chatbot.geminiApiKey') as string;
    const modelName = this.config.get('chatbot.fallbackModel') as string;
    return new ChatGoogleGenerativeAI({
      modelName,
      apiKey,
      temperature: 0.3,
      maxOutputTokens: 2_048,
      streaming: opts?.streaming ?? false,
    });
  }

  private extractToolCalls(result: any): LlmToolCall[] {
    const rawCalls = result?.tool_calls ?? result?.additional_kwargs?.tool_calls ?? [];
    if (!Array.isArray(rawCalls) || rawCalls.length === 0) {
      return [];
    }
    return rawCalls.map((tc: any) => {
      const fn = tc.function ?? tc;
      let args: Record<string, unknown> = {};
      if (typeof fn.arguments === 'string') {
        try {
          args = JSON.parse(fn.arguments);
        } catch {
          args = {};
        }
      } else if (typeof fn.arguments === 'object' && fn.arguments !== null) {
        args = fn.arguments as Record<string, unknown>;
      }
      return {
        name: fn.name ?? '',
        arguments: args,
      };
    }).filter((tc: LlmToolCall) => tc.name);
  }

  private toLangChainMessages(messages: LlmMessage[]): BaseMessage[] {
    return messages.map((msg) => {
      switch (msg.role) {
        case 'system':
          return new SystemMessage(msg.content);
        case 'user':
          return new HumanMessage(msg.content);
        case 'assistant':
          return new AIMessage(msg.content);
        default:
          return new HumanMessage(msg.content);
      }
    });
  }
}
