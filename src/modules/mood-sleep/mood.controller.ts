import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { HistoryQueryDto } from './dto/history-query.dto';
import {
  CreateMoodLogDto,
  MoodHistoryResponseDto,
  MoodLogResponseDto,
} from './dto/mood.dto';
import { MoodSleepService } from './mood-sleep.service';

@ApiTags('mood')
@ApiBearerAuth('access-token')
@Controller('mood')
export class MoodController {
  constructor(private readonly moodSleep: MoodSleepService) {}

  @Post('logs')
  @ApiOperation({ summary: 'Log daily mood.' })
  logMood(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMoodLogDto,
  ): Promise<MoodLogResponseDto> {
    return this.moodSleep.logMood(user.id, dto);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get chart-ready mood history.' })
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: HistoryQueryDto,
  ): Promise<MoodHistoryResponseDto> {
    return this.moodSleep.moodHistory(user.id, query);
  }
}
