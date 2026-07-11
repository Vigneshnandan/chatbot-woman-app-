import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { HistoryQueryDto } from './dto/history-query.dto';
import {
  CreateSleepLogDto,
  SleepHistoryResponseDto,
  SleepLogResponseDto,
} from './dto/sleep.dto';
import { MoodSleepService } from './mood-sleep.service';

@ApiTags('sleep')
@ApiBearerAuth('access-token')
@Controller('sleep')
export class SleepController {
  constructor(private readonly moodSleep: MoodSleepService) {}

  @Post('logs')
  @ApiOperation({ summary: 'Log sleep.' })
  logSleep(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSleepLogDto,
  ): Promise<SleepLogResponseDto> {
    return this.moodSleep.logSleep(user.id, dto);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get chart-ready sleep history.' })
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: HistoryQueryDto,
  ): Promise<SleepHistoryResponseDto> {
    return this.moodSleep.sleepHistory(user.id, query);
  }
}
