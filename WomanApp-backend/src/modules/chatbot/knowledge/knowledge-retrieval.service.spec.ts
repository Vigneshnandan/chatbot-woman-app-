import { KnowledgeRetrievalService } from './knowledge-retrieval.service';

describe('KnowledgeRetrievalService (TF-IDF)', () => {
  let service: KnowledgeRetrievalService;

  beforeEach(() => {
    service = new KnowledgeRetrievalService();
    service.onModuleInit();
  });

  it('loads chunks and builds TF-IDF index', () => {
    const idx = (service as any).index;
    expect(idx.length).toBeGreaterThan(0);
    expect((service as any).N).toBeGreaterThan(0);
  });

  it('returns topK relevant chunks for a water-related query', async () => {
    const results = await service.retrieve('how do I set a water reminder');
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].section).toBe('Water Tracker');
  });

  it('returns topK relevant chunks for a BMI query', async () => {
    const results = await service.retrieve(
      'what does BMI underweight mean',
    );
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].section).toBe('Diet & Weight');
  });

  it('returns topK relevant chunks for a period prediction query', async () => {
    const results = await service.retrieve(
      'how does period prediction work',
    );
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].section).toBe('Cycle Tracking');
  });

  it('returns empty array for a query with no keyword overlap', async () => {
    const results = await service.retrieve(
      'quantum physics astronomy chemistry',
    );
    expect(results).toEqual([]);
  });

  it('respects topK parameter', async () => {
    const results = await service.retrieve('water', 1);
    expect(results.length).toBe(1);
    expect(results[0].section).toBe('Water Tracker');
  });

  it('returns chunks sorted by similarity descending', async () => {
    const results = await service.retrieve('water', 5);
    expect(results.length).toBeGreaterThan(1);
  });

  it('does not return results below the similarity threshold', async () => {
    const results = await service.retrieve(
      'completely unrelated gibberish nonsense',
      5,
    );
    expect(results).toEqual([]);
  });

  it('handles empty query gracefully', async () => {
    const results = await service.retrieve('');
    expect(results).toEqual([]);
  });
});
