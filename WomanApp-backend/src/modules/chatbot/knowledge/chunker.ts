import * as fs from 'node:fs';
import * as path from 'node:path';

export interface KnowledgeChunk {
  id: string;
  heading: string;
  section: string;
  content: string;
}

function toSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function loadAndChunkKnowledgeBase(filePath: string): KnowledgeChunk[] {
  const raw = fs.readFileSync(path.resolve(filePath), 'utf-8');

  const h2Regex = /^## (.+)$/gm;
  const h3Regex = /^### (.+)$/gm;

  const h2Matches: { index: number; section: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = h2Regex.exec(raw)) !== null) {
    h2Matches.push({ index: m.index, section: m[1].trim() });
  }

  const chunks: KnowledgeChunk[] = [];

  for (let i = 0; i < h2Matches.length; i++) {
    const { index: h2Start, section } = h2Matches[i];
    const h2End =
      i + 1 < h2Matches.length ? h2Matches[i + 1].index : raw.length;
    const sectionBody = raw.slice(h2Start, h2End);

    const h3InSection: { index: number; heading: string }[] = [];
    let h3m: RegExpExecArray | null;
    const localRe = new RegExp(h3Regex.source, 'gm');
    while ((h3m = localRe.exec(sectionBody)) !== null) {
      h3InSection.push({ index: h3m.index, heading: h3m[1].trim() });
    }

    for (let j = 0; j < h3InSection.length; j++) {
      const { index: h3Start, heading } = h3InSection[j];
      const h3End =
        j + 1 < h3InSection.length
          ? h3InSection[j + 1].index
          : sectionBody.length;
      const rawContent = sectionBody.slice(
        h3Start + heading.length + 5,
        h3End,
      );

      chunks.push({
        id: toSlug(heading),
        heading,
        section,
        content: rawContent.trim(),
      });
    }
  }

  return chunks;
}
