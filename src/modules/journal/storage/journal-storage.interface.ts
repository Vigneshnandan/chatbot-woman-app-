export interface JournalStorage {
  normalizePhotoKey(photoKey: string | null | undefined): string | null;
  /**
   * Best-effort delete of the attachment behind `photoKey` (account-deletion
   * purge — Phase 10). Must never throw for a missing file: no upload
   * endpoint writes real files yet, so every `photoKey` currently on record
   * is a placeholder the deletion job should tolerate cleanly.
   */
  deletePhoto(photoKey: string): Promise<void>;
}

export const JOURNAL_STORAGE = Symbol('JOURNAL_STORAGE');
