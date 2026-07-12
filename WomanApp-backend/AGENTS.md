# AGENTS.md — WomanApp Backend Context

## Project
NestJS backend for a women's wellness app (PostgreSQL + Redis). Also has a frontend at `womanapp-chatbot-website/` (Vite + React 19 + Tailwind v4).

## How to run (local dev)

```bash
# 1. Start Postgres + Redis
docker compose up -d postgres redis

# 2. Prisma
npx prisma migrate deploy
npx prisma db seed

# 3. Start dev server
npm run start:dev
```

## Required env vars in .env

| Var | Notes |
|---|---|
| `JWT_ACCESS_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `JWT_REFRESH_SECRET` | Same command, different value |
| `GROQ_API_KEY` | Free at console.groq.com/keys |
| `GEMINI_API_KEY` | Free at aistudio.google.com/apikey |

Everything else (FCM, VAPID, Google Sign-In, Sentry, LangSmith) can stay blank.

## Tests
```bash
npm test        # 138 unit tests, no deps needed
npm run test:e2e
```

## Key architecture

### Chatbot
- `chatbot.service.ts` — main orchestration: safety filter → KB retrieval → LLM (Groq primary, Gemini fallback) → tool execution
- `prompt-builder.service.ts` — system prompt with `PROMPT_VERSION`, tone instructions, medical disclaimer
- `llm/llm-client.service.ts` — LangChain LLM with structured output tool calling
- `tools/chatbot-tools.service.ts` — tool schemas (logWater, logMood, logSymptom), user confirms before execution
- `safety/safety-filter.service.ts` — crisis keyword detection (988 helpline)

### Knowledge Base (TF-IDF retrieval — no API key needed)
- `knowledge/knowledge-base.md` — 39 markdown chunks documenting app features
- `knowledge/chunker.ts` — parses `##`/`###` boundaries into `KnowledgeChunk[]`
- `knowledge/knowledge-retrieval.service.ts` — builds TF-IDF index at boot from `knowledge-base.md`, no external API calls, no pre-built embeddings needed
  - Tokenizes: lowercase, strip non-alphanumeric, split whitespace, filter >1 char
  - TF: normalized by max term frequency per doc
  - IDF: smoothed `log((N+1)/(df+1)) + 1`
  - Cosine similarity, default threshold 0.15, topK=3
  - Context injected as separate `system`-role message when chunks pass threshold
  - Short-circuits before LLM for CRISIS/MEDICAL_REDIRECT/BLOCK paths
- Shared constant: `DEFAULT_SIMILARITY_THRESHOLD = 0.15`

### Important: `knowledge-base.md` asset path
The file lives at `src/modules/chatbot/knowledge/knowledge-base.md`. NestJS copies it to `dist/` via `nest-cli.json` compiler assets (`**/*.md`). The service resolves it at runtime via `path.resolve(__dirname, 'knowledge-base.md')`.

### Key files changed to remove EMBEDDINGS_API_KEY dependency
The original design used `OpenAIEmbeddings` / `GoogleGenerativeAIEmbeddings` with pre-built `kb-embeddings.json`. These were replaced with TF-IDF:
- Deleted: `EMBEDDINGS_API_KEY` from env.validation.ts, configuration.ts, .env, .env.example
- Deprecated: `scripts/build-kb-embeddings.ts`, `scripts/check-kb-embeddings.ts` (no-ops now)
- Removed: `@langchain/openai` / `@langchain/google-genai` imports from retrieval service

## Key constraints
- Every route authenticated by default (`JwtAuthGuard` global guard)
- `prisma migrate dev` fails locally (missing `vector` extension); use `prisma migrate deploy`
- Redis not strictly required at boot (graceful degradation)
- Chatbot uses Groq API for LLM, Gemini as fallback — both need valid keys
- Frontend builds static; `VITE_API_BASE_URL` and `VITE_WS_URL` baked at build time

## Known issues / blocked
1. Redis tests fail due to no Redis in test env (4 tests, pre-existing)
2. First-time `npm run start:dev` may need `npm run build` (or `nest start --watch` handles it)
3. Gemini API key in .env may be project-restricted (cannot access embedding models — not needed since TF-IDF)
