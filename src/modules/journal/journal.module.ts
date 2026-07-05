import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { JournalController } from './journal.controller';
import { JournalLockService } from './journal-lock.service';
import { JournalService } from './journal.service';
import { LocalJournalStorageService } from './storage/local-journal-storage.service';
import { JOURNAL_STORAGE } from './storage/journal-storage.interface';

/**
 * Journal module — free-text & gratitude entries, photo attachments (storage
 * abstraction), PIN/biometric lock with unlock tokens, full-text search.
 * Implemented in Phase 8.
 */
@Module({
  imports: [DashboardModule],
  controllers: [JournalController],
  providers: [
    JournalService,
    JournalLockService,
    LocalJournalStorageService,
    { provide: JOURNAL_STORAGE, useExisting: LocalJournalStorageService },
  ],
})
export class JournalModule {}
