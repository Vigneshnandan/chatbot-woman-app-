/**
 * Optional per-export context a `DataExporter` may need beyond `userId`.
 *
 * Currently only used by the journal exporter: journal entries are protected
 * by a PIN/biometric unlock token even for the account owner (Phase 8's
 * journal lock — see `JournalLockService`), and a full data export must not
 * become a bypass route for that protection. If a valid unlock token isn't
 * supplied, the journal exporter omits entry content rather than including
 * it silently.
 */
export interface DataExportContext {
  journalUnlockToken?: string;
}

/**
 * Contract for an account-lifecycle-owned "section" of the full user data
 * export (`GET /users/me/export`) — one per domain (account, cycles, water,
 * journal, ...), fanned out by `DataExportProcessor` so the export always
 * covers every table without any one module's endpoint needing to change.
 *
 * These live under `src/modules/users/export/` rather than inside each
 * feature module: a full-account data export is fundamentally an
 * account-lifecycle concern (Phase 3/10), and having ~10 feature modules
 * each export a provider back to `UsersModule` would mean threading new
 * cross-module imports through the whole app for what's a handful of
 * straightforward, self-contained Prisma queries.
 */
export interface DataExporter {
  /** Top-level key this exporter's data appears under in the export JSON. */
  key: string;
  exportForUser(userId: string, context?: DataExportContext): Promise<unknown>;
}

/** Multi-binding token: see users.module.ts for how exporters are combined into an array. */
export const DATA_EXPORTERS = Symbol('DATA_EXPORTERS');
