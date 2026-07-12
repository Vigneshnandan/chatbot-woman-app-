import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadAndChunkKnowledgeBase } from './chunker';
import { DEFAULT_SIMILARITY_THRESHOLD } from './knowledge.constants';
import type { KnowledgeChunk } from './chunker';

interface TFIDFVector {
  [term: string]: number;
}

interface IndexEntry {
  id: string;
  heading: string;
  section: string;
  content: string;
  vector: TFIDFVector;
  magnitude: number;
}

@Injectable()
export class KnowledgeRetrievalService implements OnModuleInit {
  private readonly logger = new Logger(KnowledgeRetrievalService.name);
  private index: IndexEntry[] = [];
  private idf: Map<string, number> = new Map();
  private N = 0;

  onModuleInit(): void {
    const kbPath = path.resolve(__dirname, 'knowledge-base.md');
    if (!fs.existsSync(kbPath)) {
      this.logger.warn(
        `knowledge-base.md not found at ${kbPath} — knowledge retrieval disabled`,
      );
      return;
    }

    const chunks = loadAndChunkKnowledgeBase(kbPath);
    this.N = chunks.length;
    this.buildIndex(chunks);
    this.logger.log(
      `Loaded ${this.N} chunks into TF-IDF index (${this.idf.size} unique terms)`,
    );
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1);
  }

  private buildIndex(chunks: KnowledgeChunk[]): void {
    const docTerms: { terms: string[]; chunk: KnowledgeChunk }[] = chunks.map(
      (chunk) => ({
        terms: this.tokenize(
          `${chunk.heading} ${chunk.section} ${chunk.content}`,
        ),
        chunk,
      }),
    );

    const df = new Map<string, number>();
    for (const { terms } of docTerms) {
      const seen = new Set(terms);
      for (const term of seen) {
        df.set(term, (df.get(term) || 0) + 1);
      }
    }

    for (const [term, count] of df) {
      this.idf.set(term, Math.log((this.N + 1) / (count + 1)) + 1);
    }

    for (const { terms, chunk } of docTerms) {
      const tf = new Map<string, number>();
      for (const term of terms) {
        tf.set(term, (tf.get(term) || 0) + 1);
      }
      const maxTf = Math.max(...tf.values(), 1);

      const vector: TFIDFVector = {};
      let magnitude = 0;
      for (const [term, count] of tf) {
        const tfidf = (count / maxTf) * (this.idf.get(term) || 0);
        vector[term] = tfidf;
        magnitude += tfidf * tfidf;
      }
      magnitude = Math.sqrt(magnitude);

      this.index.push({
        id: chunk.id,
        heading: chunk.heading,
        section: chunk.section,
        content: chunk.content,
        vector,
        magnitude,
      });
    }
  }

  private buildQueryVector(queryTerms: string[]): {
    vector: TFIDFVector;
    magnitude: number;
  } {
    const qtf = new Map<string, number>();
    for (const term of queryTerms) {
      qtf.set(term, (qtf.get(term) || 0) + 1);
    }
    const maxQtf = Math.max(...qtf.values(), 1);
    const vector: TFIDFVector = {};
    let magnitude = 0;
    for (const [term, count] of qtf) {
      const tfidf = (count / maxQtf) * (this.idf.get(term) || 0);
      vector[term] = tfidf;
      magnitude += tfidf * tfidf;
    }
    return { vector, magnitude: Math.sqrt(magnitude) };
  }

  retrieve(
    query: string,
    topK = 3,
    threshold = DEFAULT_SIMILARITY_THRESHOLD,
  ): KnowledgeChunk[] {
    const queryTerms = this.tokenize(query);
    if (queryTerms.length === 0) return [];

    const { vector: qVector, magnitude: qMagnitude } =
      this.buildQueryVector(queryTerms);
    if (qMagnitude === 0) return [];

    const scored = this.index.map((entry) => {
      let dotProduct = 0;
      for (const term in qVector) {
        if (entry.vector[term]) {
          dotProduct += qVector[term] * entry.vector[term];
        }
      }
      const similarity =
        dotProduct / (qMagnitude * (entry.magnitude || 1));
      return { entry, similarity };
    });

    scored.sort((a, b) => b.similarity - a.similarity);

    return scored
      .filter((s) => s.similarity >= threshold)
      .slice(0, topK)
      .map(({ entry }) => ({
        id: entry.id,
        heading: entry.heading,
        section: entry.section,
        content: entry.content,
      }));
  }
}
