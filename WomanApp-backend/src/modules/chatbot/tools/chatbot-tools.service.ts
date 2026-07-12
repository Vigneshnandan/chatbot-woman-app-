import { Injectable } from '@nestjs/common';
import type { LlmTool } from '../llm/llm-client.service';

export type ToolName = 'logWater' | 'logMood' | 'logSymptom';

export interface ProposedAction {
  actionId: string;
  toolName: ToolName;
  arguments: Record<string, unknown>;
  summary: string;
}

/**
 * Tool schemas that describe what the LLM can propose.
 * Each schema matches the validation rules of the corresponding DTO
 * (CreateWaterLogDto, CreateMoodLogDto, CreateSymptomLogDto) exactly.
 */
const LOG_WATER_SCHEMA: LlmTool = {
  type: 'function',
  function: {
    name: 'logWater',
    description:
      'Log a water intake entry. Call this when the user says they drank water. Extract the amount in ml: "250ml" → 250, "1 litre" → 1000, "a glass" → 250. Ask if unclear.',
    parameters: {
      type: 'object',
      properties: {
        amountMl: {
          type: 'number',
          description: 'Water amount in ml. Must be 1–5000. Extract numeric value from user message. 250ml→250, 1L→1000, a glass→250.',
          minimum: 1,
          maximum: 5000,
        },
        occurredAt: {
          type: 'string',
          format: 'date-time',
          description:
            'ISO 8601 timestamp. Omit to default to now.',
        },
      },
      required: ['amountMl'],
    },
  },
};

const LOG_MOOD_SCHEMA: LlmTool = {
  type: 'function',
  function: {
    name: 'logMood',
    description:
      'Log a mood entry. Infer the mood score from the user\'s sentiment: 1=terrible, 2=bad, 3=okay/neutral, 4=good, 5=great. Optionally extract up to 12 descriptive tags.',
    parameters: {
      type: 'object',
      properties: {
        moodScore: {
          type: 'number',
          description: 'Mood score from 1 (worst) to 5 (best). Infer from sentiment: 1=terrible, 2=bad, 3=okay, 4=good, 5=great.',
          minimum: 1,
          maximum: 5,
        },
        tags: {
          type: 'array',
          description:
            'Optional tags describing the mood (max 12). Examples: "happy", "stressed", "energetic". Extract from descriptive words the user uses.',
          items: { type: 'string' },
          maxItems: 12,
        },
        occurredAt: {
          type: 'string',
          format: 'date-time',
          description:
            'Optional ISO 8601 timestamp of when the mood was recorded (defaults to now if omitted).',
        },
      },
      required: ['moodScore'],
    },
  },
};

const LOG_SYMPTOM_SCHEMA: LlmTool = {
  type: 'function',
  function: {
    name: 'logSymptom',
    description:
      'Log a symptom entry. Extract one or more symptom names from the user\'s description. Common symptoms: headache, cramps, bloating, fatigue, nausea, backache, acne, mood swings, insomnia. At least one tag is required.',
    parameters: {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          description:
            'Symptom tags — one or more symptoms the user described. Examples: "headache", "cramps", "bloating", "fatigue", "nausea", "backache". Extract from natural language (e.g. "I have a headache" → ["headache"]; "feeling bloated and tired" → ["bloating", "fatigue"]).',
          items: { type: 'string' },
          minItems: 1,
        },
        occurredAt: {
          type: 'string',
          format: 'date-time',
          description:
            'Optional ISO 8601 timestamp of when the symptom occurred (defaults to now if omitted).',
        },
      },
      required: ['tags'],
    },
  },
};

export const ALL_TOOLS: LlmTool[] = [
  LOG_WATER_SCHEMA,
  LOG_MOOD_SCHEMA,
  LOG_SYMPTOM_SCHEMA,
];

@Injectable()
export class ChatbotToolsService {
  listAvailableTools(): LlmTool[] {
    return ALL_TOOLS;
  }
}
