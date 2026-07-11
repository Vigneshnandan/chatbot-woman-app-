import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  DATA_EXPORTERS,
  type DataExporter,
} from '../export/data-exporter.interface';

export interface DataExportJobData {
  userId: string;
  /** See DataExportContext — threaded through to the journal exporter only. */
  journalUnlockToken?: string;
}

/** Builds the full JSON export by fanning out to every registered {@link DataExporter}. */
@Processor('data-export')
export class DataExportProcessor extends WorkerHost {
  constructor(
    @Inject(DATA_EXPORTERS) private readonly exporters: DataExporter[],
  ) {
    super();
  }

  async process(job: Job<DataExportJobData>): Promise<Record<string, unknown>> {
    const sections: Record<string, unknown> = {};
    for (const exporter of this.exporters) {
      sections[exporter.key] = await exporter.exportForUser(job.data.userId, {
        journalUnlockToken: job.data.journalUnlockToken,
      });
    }
    return { exportedAt: new Date().toISOString(), data: sections };
  }
}
