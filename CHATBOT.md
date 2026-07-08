# Chatbot Module — WomanApp AI Assistant

## Overview

In-app AI assistant that lets users chat with an LLM to ask wellness questions, get app guidance, and **log health data (water, mood, symptoms) via natural language** using tool-calling.

---

## Architecture

```
User → REST/WS → ChatbotController/Gateway → ChatbotService → LlmClientService → Groq API (primary)
                                                                   │                 └─ Gemini API (fallback)
                                                                   └─ PromptBuilderService
                                                                   └─ SafetyFilterService
                                                                   └─ ChatbotToolsService
                                                                   └─ ContextBuilderService (Tier 2)
```

| Layer | File | Role |
|---|---|---|
| Controller | `chatbot.controller.ts` | REST endpoints |
| Gateway | `chatbot.gateway.ts` | WebSocket (Socket.IO) streaming |
| Service | `chatbot.service.ts` | Business logic, caching, orchestration |
| LLM Client | `llm/llm-client.service.ts` | Primary (Groq) + fallback (Gemini) |
| Prompt Builder | `prompt/prompt-builder.service.ts` | System prompt + medical disclaimer |
| Safety Filter | `safety/safety-filter.service.ts` | Crisis/medical/block keyword detection |
| Tools | `tools/chatbot-tools.service.ts` | Tool schemas (logWater, logMood, logSymptom) |
| Context | `context/context-builder.service.ts` | Tier 2: vector embeddings + personal context |

---

## Endpoints

All under `/api/v1/chatbot`. Authenticated via JWT (`Authorization: Bearer <token>`).

| Method | Path | Description |
|---|---|---|
| `POST` | `/conversations` | Create a new conversation |
| `GET` | `/conversations` | List all conversations for the user |
| `POST` | `/conversations/{id}/messages` | Send a message (rate-limited, safety-filtered) |
| `POST` | `/messages/{messageId}/confirm-action` | Confirm a proposed tool action and execute it |
| `POST` | `/messages/{messageId}/reject-action` | Reject a proposed tool action (audit only) |
| `PATCH` | `/messages/{messageId}/flag` | Flag a message as inappropriate |
| `DELETE` | `/conversations/{id}` | Soft-delete a conversation |
| `POST` | `/actions` | Record an action decision (alternative audit endpoint) |

---

## Tool Calling Flow

1. User sends `"I drank 250ml of water"`
2. LLM detects intent → returns `tool_calls` with `{name: "logWater", arguments: {amountMl: 250}}`
3. Response is stored with `proposedAction` in assistant message `metadata`
4. Client calls `POST /messages/{id}/confirm-action` to execute:
   - `executeToolAction` routes to `WaterService.logWater` / `MoodSleepService.logMood` / `MoodSleepService.logSymptom`
   - Audited via `AuditLogService`
5. Or `POST /messages/{id}/reject-action` to audit only (no data written)

### Tools

| Tool | Parameters | Service Target |
|---|---|---|
| `logWater` | `amountMl: number` (required), `occurredAt?: string` | `WaterService.logWater` |
| `logMood` | `moodScore: number` (1-5), `tags?: string[]`, `occurredAt?: string` | `MoodSleepService.logMood` |
| `logSymptom` | `tags: string[]` (min 1), `occurredAt?: string` | `MoodSleepService.logSymptom` |

### Fallback Parsing

If the LLM returns empty arguments, a regex-based `fillMissingArgs` method extracts values from the user's message (e.g., `"250ml"` → `amountMl: 250`, `"headache"` → `tags: ["headache"]`).

---

## Safety Filter

Built-in keyword detection runs **before** any LLM call in `sendMessage()`.

| Result | Behaviour |
|---|---|
| `SAFE` | Proceeds to LLM |
| `CRISIS` | Returns crisis helpline message, no LLM call |
| `MEDICAL` | Returns medical disclaimer redirect, no LLM call |
| `BLOCK` | Returns blocked message, no LLM call |

Crisis keywords include self-harm patterns ("kill myself", "hurt myself", etc.). Medical keywords include "chest pain", "heart attack", "stroke", etc.

---

## Models

| Tier | Provider | Model | Env Var |
|---|---|---|---|
| Primary | Groq (OpenAI-compatible) | `llama-3.3-70b-versatile` | `GROQ_API_KEY` |
| Fallback | Google Gemini | `gemini-2.0-flash-exp` | `GEMINI_API_KEY` |

Configuration via `.env`:
```
CHATBOT_ENABLED=true
CHATBOT_PRIMARY_MODEL=llama-3.3-70b-versatile
CHATBOT_FALLBACK_MODEL=gemini-2.0-flash-exp
GROQ_API_KEY=gsk_...
GEMINI_API_KEY=...
```

---

## Caching (Redis)

| Cache | Key Pattern | TTL | Behaviour |
|---|---|---|---|
| Messages | `chatbot:conversation:{id}:messages` | 24h | Last 10 messages, read-through Postgres, invalidated on send/delete |
| Recent conversations | `chatbot:user:{userId}:recent` | 24h | Touch on any activity |

---

## Rate Limiting

Named `chatbot` throttler bucket (separate from global and auth buckets):
- Default: 20 requests / 60s window
- Configurable via `CHATBOT_RATE_LIMIT_TTL` / `CHATBOT_RATE_LIMIT_LIMIT`
- Applied to `POST /conversations/{id}/messages` and WebSocket `sendMessage`

---

## Metrics (Prometheus)

| Metric | Type | Labels |
|---|---|---|
| `chatbot_requests_total` | Counter | `role` (user/assistant) |
| `chatbot_request_duration_seconds` | Histogram | `role` |
| `chatbot_llm_fallback_total` | Counter | — |
| `chatbot_rate_limit_hits_total` | Counter | — |

---

## Tier 2 — Vector Context (optional)

Gated by `CHATBOT_TIER_2_ENABLED=true`.

- `CREATE EXTENSION vector` migration
- `ChatContextEmbedding` Prisma model (1536-dim vector)
- `VectorRepository` with raw SQL upsert + cosine-similarity search
- `ContextBuilderService` reads CyclesService / WaterService / MoodSleepService data and strips PII via `scrubIdentifiers()`

---

## Client Packages

| Package | Location | Description |
|---|---|---|
| `@womanapp/shared-client` | `packages/shared-client/` | TypeScript types, REST client, WebSocket client |
| `@womanapp/web-widget` | `packages/web-widget/` | React/Next.js chat widget (FAB + panel + disclosures) |
| `@womanapp/mobile-widget` | `packages/mobile-widget/` | React Native chat widget (port of web widget) |

---

## Related Files

| File | Purpose |
|---|---|
| `src/modules/chatbot/chatbot.service.ts` | Core business logic |
| `src/modules/chatbot/chatbot.controller.ts` | REST endpoints |
| `src/modules/chatbot/chatbot.gateway.ts` | WebSocket streaming |
| `src/modules/chatbot/llm/llm-client.service.ts` | LLM client (Groq + Gemini) |
| `src/modules/chatbot/tools/chatbot-tools.service.ts` | Tool schemas |
| `src/modules/chatbot/prompt/prompt-builder.service.ts` | System prompt |
| `src/modules/chatbot/safety/safety-filter.service.ts` | Crisis/medical/block filter |
| `src/modules/chatbot/context/context-builder.service.ts` | Tier 2 personal context |
| `src/modules/chatbot/context/vector.repository.ts` | pgvector operations |
| `src/modules/chatbot/dto/` | DTOs: SendMessageDto, ConfirmActionDto, etc. |
| `src/modules/chatbot/export/chatbot-data-exporter.ts` | Data export for account deletion |
| `src/config/env.validation.ts` | Zod validation for all chatbot env vars |
| `src/config/configuration.ts` | Namespaced config registration |
