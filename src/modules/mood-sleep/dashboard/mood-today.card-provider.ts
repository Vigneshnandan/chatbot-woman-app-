import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { MoodSleepService } from '../mood-sleep.service';

@Injectable()
@DashboardCard({ key: 'mood_today', availableFromPhase: 8 })
export class MoodTodayCardProvider implements DashboardCardProvider {
  key = 'mood_today';
  availableFromPhase = 8;

  constructor(private readonly moodSleep: MoodSleepService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.moodSleep.getMoodToday(userId);
  }
}
