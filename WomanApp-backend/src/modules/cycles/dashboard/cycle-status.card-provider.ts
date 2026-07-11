import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { CyclesService } from '../cycles.service';

@Injectable()
@DashboardCard({ key: 'cycle_status', availableFromPhase: 1 })
export class CycleStatusCardProvider implements DashboardCardProvider {
  readonly key = 'cycle_status';
  readonly availableFromPhase = 1;

  constructor(private readonly cycles: CyclesService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.cycles.getDashboardStatus(userId);
  }
}
