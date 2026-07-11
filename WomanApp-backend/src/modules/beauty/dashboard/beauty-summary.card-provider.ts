import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { BeautyService } from '../beauty.service';

@Injectable()
@DashboardCard({ key: 'beauty_summary', availableFromPhase: 9 })
export class BeautySummaryCardProvider implements DashboardCardProvider {
  key = 'beauty_summary';
  availableFromPhase = 9;

  constructor(private readonly beauty: BeautyService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.beauty.dashboard(userId);
  }
}
