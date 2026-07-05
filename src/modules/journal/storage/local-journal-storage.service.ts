import { Injectable } from '@nestjs/common';
import { JournalStorage } from './journal-storage.interface';

@Injectable()
export class LocalJournalStorageService implements JournalStorage {
  normalizePhotoKey(photoKey: string | null | undefined): string | null {
    if (!photoKey) {
      return null;
    }
    return photoKey.replace(/^\/+/, '');
  }
}
