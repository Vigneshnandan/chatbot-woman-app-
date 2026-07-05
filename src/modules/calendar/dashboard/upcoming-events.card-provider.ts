import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { CalendarService } from '../calendar.service';

@Injectable()
@DashboardCard({ key: 'upcoming_events', availableFromPhase: 8 })
export class UpcomingEventsCardProvider implements DashboardCardProvider {
  key = 'upcoming_events';
  availableFromPhase = 8;

  constructor(private readonly calendar: CalendarService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.calendar.getUpcomingForDashboard(userId);
  }
}
