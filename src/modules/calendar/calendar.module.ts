import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { CyclesModule } from '../cycles/cycles.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { UpcomingEventsCardProvider } from './dashboard/upcoming-events.card-provider';

/**
 * Calendar module — event CRUD, RFC 5545 recurrence expansion, and read-only
 * virtual cycle-prediction entries sourced live from the tracker. Phase 8.
 */
@Module({
  imports: [DashboardModule, NotificationsModule, CyclesModule],
  controllers: [CalendarController],
  providers: [CalendarService, UpcomingEventsCardProvider],
  exports: [CalendarService],
})
export class CalendarModule {}
