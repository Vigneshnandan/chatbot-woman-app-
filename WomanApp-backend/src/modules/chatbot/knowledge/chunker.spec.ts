import { loadAndChunkKnowledgeBase, type KnowledgeChunk } from './chunker';
import * as fs from 'node:fs';
import * as path from 'node:path';

const KB_PATH = path.resolve(__dirname, 'knowledge-base.md');

describe('loadAndChunkKnowledgeBase', () => {
  let chunks: KnowledgeChunk[];

  beforeAll(() => {
    chunks = loadAndChunkKnowledgeBase(KB_PATH);
  });

  it('loads the knowledge-base.md file', () => {
    expect(fs.existsSync(KB_PATH)).toBe(true);
  });

  it('every chunk has a non-empty id, heading, section, and content', () => {
    for (const chunk of chunks) {
      expect(chunk.id).toBeTruthy();
      expect(chunk.heading).toBeTruthy();
      expect(chunk.section).toBeTruthy();
      expect(chunk.content).toBeTruthy();
    }
  });

  it('all chunk ids are unique', () => {
    const ids = chunks.map((c) => c.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('chunk count matches the number of ### headings in the file', () => {
    const raw = fs.readFileSync(KB_PATH, 'utf-8');
    const h3Count = (raw.match(/^### /gm) || []).length;
    expect(chunks.length).toBe(h3Count);
  });

  it('chunk ids are sensible slugs, not garbled', () => {
    const idPattern = /^[a-z][a-z0-9-]*[a-z0-9]$/;
    for (const chunk of chunks) {
      expect(chunk.id).toMatch(idPattern);
    }
  });

  it('prints chunk count and ids for CI visibility', () => {
    console.log(`\nTotal chunks: ${chunks.length}`);
    console.log('Chunk IDs:');
    for (const chunk of chunks) {
      console.log(`  [${chunk.section}] ${chunk.id}`);
    }
  });
});
