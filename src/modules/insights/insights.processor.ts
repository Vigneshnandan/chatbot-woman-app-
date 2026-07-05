import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { INSIGHTS_QUEUE } from './insights.constants';
import { InsightsService } from './insights.service';

@Processor(INSIGHTS_QUEUE)
export class InsightsProcessor extends WorkerHost {
  constructor(private readonly insights: InsightsService) {
    super();
  }

  async process(job: Job<{ userId: string }>): Promise<void> {
    await this.insights.computeForUser(job.data.userId);
  }
}
