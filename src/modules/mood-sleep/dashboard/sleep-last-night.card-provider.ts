import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { MoodSleepService } from '../mood-sleep.service';

@Injectable()
@DashboardCard({ key: 'sleep_last_night', availableFromPhase: 8 })
export class SleepLastNightCardProvider implements DashboardCardProvider {
  key = 'sleep_last_night';
  availableFromPhase = 8;

  constructor(private readonly moodSleep: MoodSleepService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.moodSleep.getSleepLastNight(userId);
  }
}
