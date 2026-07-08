-- AI Assistant (In-App Chatbot) Tier 2: pgvector extension and context embeddings.
-- CREATE EXTENSION is idempotent via IF NOT EXISTS.
-- The embedding column uses vector(1536) for OpenAI text-embedding-3-small dimensions.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE "chat_context_embeddings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(1536) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_context_embeddings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "chat_context_embeddings_user_id_idx" ON "chat_context_embeddings"("user_id");

ALTER TABLE "chat_context_embeddings" ADD CONSTRAINT "chat_context_embeddings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
