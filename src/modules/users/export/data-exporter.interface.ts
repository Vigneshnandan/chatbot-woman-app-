/**
 * Contract for a module-owned "section" of the full user data export
 * (Phase 10 will register one of these per feature module — cycles, water,
 * journal, etc. — so `GET /users/me/export` eventually covers every table
 * without this module needing to change).
 */
export interface DataExporter {
  /** Top-level key this exporter's data appears under in the export JSON. */
  key: string;
  exportForUser(userId: string): Promise<unknown>;
}

/** Multi-binding token: see users.module.ts for how exporters are combined into an array. */
export const DATA_EXPORTERS = Symbol('DATA_EXPORTERS');
