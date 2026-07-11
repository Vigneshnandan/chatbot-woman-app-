import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CyclesService } from '../../cycles/cycles.service';
import { MoodSleepService } from '../../mood-sleep/mood-sleep.service';
import { WaterService } from '../../water/water.service';

interface PersonalContext {
  /** The userId this context was built for. */
  userId: string;
  /** Flag indicating Tier-2 is enabled. When false, context is an empty placeholder. */
  tier2Enabled: boolean;
  /** Summarised personal data to inject into the LLM prompt. */
  summary: string[];
  /** Semantic search results from the embedding store. */
  retrievedContext: string[];
}

@Injectable()
export class ContextBuilderService {
  private readonly logger = new Logger(ContextBuilderService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly cycles: CyclesService,
    private readonly water: WaterService,
    private readonly moodSleep: MoodSleepService,
  ) {}

  async buildForUser(userId: string): Promise<PersonalContext> {
    const chatbot = this.config.getOrThrow<{ tier2Enabled: boolean }>(
      'chatbot',
    );
    if (!chatbot.tier2Enabled) {
      return {
        userId,
        tier2Enabled: false,
        summary: [],
        retrievedContext: [],
      };
    }

    const summaryParts: string[] = [];

    try {
      const cycleStatus = await this.cycles.getDashboardStatus(userId);
      summaryParts.push(
        `Cycle: day ${cycleStatus.currentCycleDay ?? '?'} of ${cycleStatus.currentPhase ?? '?'} phase.`,
      );
    } catch (err) {
      this.logger.warn(`Failed to fetch cycle status: ${(err as Error).message}`);
    }

    try {
      const waterToday = await this.water.getToday(userId);
      summaryParts.push(
        `Water today: ${waterToday.totalMl ?? 0}ml of ${waterToday.goalMl ?? 2000}ml goal.`,
      );
    } catch (err) {
      this.logger.warn(`Failed to fetch water data: ${(err as Error).message}`);
    }

    try {
      const moodToday = await this.moodSleep.getMoodToday(userId);
      if (moodToday && typeof (moodToday as any).averageScore === 'number') {
        summaryParts.push(
          `Mood today: ${(moodToday as any).averageScore}/5 (${(moodToday as any).entryCount ?? 0} entries).`,
        );
      }
    } catch (err) {
      this.logger.warn(`Failed to fetch mood data: ${(err as Error).message}`);
    }

    try {
      const sleepLastNight = await this.moodSleep.getSleepLastNight(userId);
      if (sleepLastNight) {
        const s = sleepLastNight as any;
        summaryParts.push(
          `Sleep last night: ${s.durationMinutes ?? '?'} minutes, quality ${s.quality ?? '?'}/5.`,
        );
      }
    } catch (err) {
      this.logger.warn(`Failed to fetch sleep data: ${(err as Error).message}`);
    }

    return {
      userId,
      tier2Enabled: true,
      summary: summaryParts,
      retrievedContext: [],
    };
  }

  /** Strips names, emails, and location-like fields from user-provided content. */
  scrubIdentifiers(text: string): string {
    return text
      .replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, '[NAME]')
      .replace(/\b[\w.-]+@[\w.-]+\.\w+\b/g, '[EMAIL]')
      .replace(
        /\b\d{1,3}\s+\w+\s+(Street|Road|Ave|Drive|Lane|Blvd|Way|Court|Plaza|Square)\b/gi,
        '[LOCATION]',
      )
      .replace(/\b\d{5}(-\d{4})?\b/g, '[ZIP]');
  }
}
