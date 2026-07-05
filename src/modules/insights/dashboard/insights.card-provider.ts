import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { InsightsService } from '../insights.service';

@Injectable()
@DashboardCard({ key: 'insights', availableFromPhase: 9 })
export class InsightsCardProvider implements DashboardCardProvider {
  key = 'insights';
  availableFromPhase = 9;

  constructor(private readonly insights: InsightsService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.insights.dashboard(userId);
  }
}
