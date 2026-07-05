import { Body, Controller, Get, HttpCode, Query, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { SyncBatchRequestDto } from './dto/sync-batch.dto';
import { SyncBatchResponseDto } from './dto/sync-batch-response.dto';
import {
  SyncChangesQueryDto,
  SyncChangesResponseDto,
} from './dto/sync-changes.dto';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth('access-token')
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('batch')
  @HttpCode(207)
  @ApiOperation({ summary: 'Apply a batch of offline sync operations.' })
  batch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SyncBatchRequestDto,
  ): Promise<SyncBatchResponseDto> {
    return this.sync.batch(user.id, dto.operations);
  }

  @Get('changes')
  @ApiOperation({ summary: 'Get server-side changes since a sync cursor.' })
  changes(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SyncChangesQueryDto,
  ): Promise<SyncChangesResponseDto> {
    return this.sync.changes(user.id, query.since);
  }
}
