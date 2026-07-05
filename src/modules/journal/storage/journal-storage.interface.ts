export interface JournalStorage {
  normalizePhotoKey(photoKey: string | null | undefined): string | null;
}

export const JOURNAL_STORAGE = Symbol('JOURNAL_STORAGE');
