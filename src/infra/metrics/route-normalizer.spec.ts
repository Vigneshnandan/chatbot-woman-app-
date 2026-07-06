import { normalizeRoute } from './route-normalizer';

describe('normalizeRoute', () => {
  it('collapses a UUID path segment', () => {
    expect(
      normalizeRoute('/api/v1/water/logs/3f9c1e2a-1b2c-4d5e-8f9a-0b1c2d3e4f5a'),
    ).toBe('/api/v1/water/logs/:id');
  });

  it('collapses a date path segment', () => {
    expect(normalizeRoute('/api/v1/calendar/notes/2026-11-01')).toBe(
      '/api/v1/calendar/notes/:date',
    );
  });

  it('collapses a numeric path segment', () => {
    expect(normalizeRoute('/api/v1/roles/42')).toBe('/api/v1/roles/:id');
  });

  it('handles multiple parameterized segments in one path', () => {
    expect(
      normalizeRoute(
        '/api/v1/beauty/routines/3f9c1e2a-1b2c-4d5e-8f9a-0b1c2d3e4f5a/steps/7',
      ),
    ).toBe('/api/v1/beauty/routines/:id/steps/:id');
  });

  it('leaves a route with no parameters unchanged', () => {
    expect(normalizeRoute('/api/v1/water/logs')).toBe('/api/v1/water/logs');
  });

  it('leaves the health/ready probes unchanged', () => {
    expect(normalizeRoute('/health')).toBe('/health');
    expect(normalizeRoute('/ready')).toBe('/ready');
  });
});
