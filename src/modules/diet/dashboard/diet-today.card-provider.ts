import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { DietService } from '../diet.service';

@Injectable()
@DashboardCard({ key: 'diet_today', availableFromPhase: 9 })
export class DietTodayCardProvider implements DashboardCardProvider {
  key = 'diet_today';
  availableFromPhase = 9;

  constructor(private readonly diet: DietService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.diet.today(userId);
  }
}
