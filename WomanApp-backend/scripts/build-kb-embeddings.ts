/** @deprecated TF-IDF retrieval no longer needs pre-built embeddings. */
import * as path from 'node:path';

const KB_PATH = path.resolve(
  __dirname,
  '../src/modules/chatbot/knowledge/knowledge-base.md',
);

console.log(`[kb:build] TF-IDF retrieval reads directly from:\n  ${KB_PATH}`);
console.log('[kb:build] No pre-built embeddings required. Done.');
