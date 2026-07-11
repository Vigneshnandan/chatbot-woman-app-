import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { JournalStorage } from './journal-storage.interface';

@Injectable()
export class LocalJournalStorageService implements JournalStorage {
  private readonly logger = new Logger(LocalJournalStorageService.name);
  private readonly storageDir: string;

  constructor(config: ConfigService) {
    this.storageDir = path.resolve(
      config.getOrThrow<string>('journal.photoStorageDir'),
    );
  }

  normalizePhotoKey(photoKey: string | null | undefined): string | null {
    if (!photoKey) {
      return null;
    }
    return photoKey.replace(/^\/+/, '');
  }

  async deletePhoto(photoKey: string): Promise<void> {
    const normalized = this.normalizePhotoKey(photoKey);
    if (!normalized) {
      return;
    }

    // photoKey is client-supplied (see prisma/schema.prisma) — resolve it and
    // verify the result still lands inside storageDir before touching the
    // filesystem, so a key like "../../etc/passwd" can't escape the sandbox.
    const resolved = path.resolve(this.storageDir, normalized);
    if (
      resolved !== this.storageDir &&
      !resolved.startsWith(this.storageDir + path.sep)
    ) {
      this.logger.warn(
        `Refusing to delete photoKey outside the storage directory: ${photoKey}`,
      );
      return;
    }

    try {
      await fs.unlink(resolved);
    } catch (err) {
      // No upload endpoint writes real files yet, so ENOENT is the expected
      // outcome today — tolerate it (and any other error) rather than let a
      // missing attachment block the account-deletion purge.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(
          `Failed to delete journal photo "${photoKey}": ${(err as Error).message}`,
        );
      }
    }
  }
}
