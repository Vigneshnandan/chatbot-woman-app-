import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { WaterService } from '../water.service';

@Injectable()
@DashboardCard({ key: 'water_today', availableFromPhase: 1 })
export class WaterTodayCardProvider implements DashboardCardProvider {
  readonly key = 'water_today';
  readonly availableFromPhase = 1;

  constructor(private readonly water: WaterService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.water.getToday(userId);
  }
}
