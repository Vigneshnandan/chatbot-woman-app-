import { Injectable } from '@nestjs/common';
import {
  DashboardCard,
  DashboardCardProvider,
} from '../../dashboard/dashboard-card.decorator';
import { FitnessService } from '../fitness.service';

@Injectable()
@DashboardCard({ key: 'fitness_summary', availableFromPhase: 9 })
export class FitnessSummaryCardProvider implements DashboardCardProvider {
  key = 'fitness_summary';
  availableFromPhase = 9;

  constructor(private readonly fitness: FitnessService) {}

  fetchData(userId: string): Promise<unknown> {
    return this.fitness.dashboard(userId);
  }
}
