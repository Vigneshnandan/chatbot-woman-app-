import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { InsightsService } from './insights.service';

@ApiTags('insights')
@ApiBearerAuth('access-token')
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  @ApiOperation({ summary: 'Get non-diagnostic cross-module insights.' })
  list(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.insights.list(user.id);
  }
}
