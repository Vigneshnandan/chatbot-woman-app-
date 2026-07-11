import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { PrismaService } from '../../../infra/prisma/prisma.service';

/**
 * Client-reported "opened" events, for internal engagement analytics
 * (never surfaced back to end users — see docs on notification_delivery_log).
 */
@ApiTags('notifications')
@ApiBearerAuth('access-token')
@Controller('notifications/delivery-log')
export class DeliveryLogController {
  constructor(private readonly prisma: PrismaService) {}

  @Post(':id/opened')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Report that a delivered notification was opened by the user.',
  })
  async reportOpened(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    // Single query scoped to (id, userId): a delivery log belonging to
    // another user looks identical to one that doesn't exist at all — no
    // separate existence-then-ownership check that could leak which ids
    // are valid for someone else's account.
    const entry = await this.prisma.notificationDeliveryLog.findFirst({
      where: { id, userId: user.id },
    });
    if (!entry) {
      throw new NotFoundException({
        code: 'DELIVERY_LOG_NOT_FOUND',
        message: 'No such delivery log entry.',
      });
    }

    // Idempotent: only the first "opened" report is recorded.
    if (!entry.openedAt) {
      await this.prisma.notificationDeliveryLog.update({
        where: { id },
        data: { openedAt: new Date() },
      });
    }
  }
}
