/** @deprecated TF-IDF retrieval no longer needs pre-built embeddings. */
import * as fs from 'node:fs';
import * as path from 'node:path';

const KB_MD = path.resolve(
  __dirname,
  '../src/modules/chatbot/knowledge/knowledge-base.md',
);

if (!fs.existsSync(KB_MD)) {
  console.error(`[kb:check] ERROR: ${KB_MD} does not exist.`);
  process.exit(1);
}

console.log('[kb:check] OK — knowledge-base.md present.');
