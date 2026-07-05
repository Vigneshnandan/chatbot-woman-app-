import { Injectable, Logger } from '@nestjs/common';
import type { Mailer } from './mailer.interface';

/**
 * Dev/console mailer: logs the reset link instead of sending real email.
 * Swap for an SMTP adapter behind the same {@link Mailer} interface later —
 * nothing outside this file needs to change.
 */
@Injectable()
export class ConsoleMailerService implements Mailer {
  private readonly logger = new Logger(ConsoleMailerService.name);

  async sendPasswordResetEmail(params: {
    to: string;
    resetUrl: string;
    ttlMinutes: number;
  }): Promise<void> {
    this.logger.log(
      `[dev-mailer] Password reset for ${params.to}: ${params.resetUrl} ` +
        `(expires in ${params.ttlMinutes} min)`,
    );
    await Promise.resolve();
  }
}
