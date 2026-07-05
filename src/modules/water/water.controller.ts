import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { CreateWaterLogDto } from './dto/create-water-log.dto';
import { UpdateWaterGoalDto } from './dto/update-water-goal.dto';
import { WaterGoalResponseDto } from './dto/water-goal-response.dto';
import { WaterHistoryQueryDto } from './dto/water-history-query.dto';
import { WaterHistoryResponseDto } from './dto/water-history-response.dto';
import { WaterLogResponseDto } from './dto/water-log-response.dto';
import { WaterTodayResponseDto } from './dto/water-today-response.dto';
import { WaterService } from './water.service';

@ApiTags('water')
@ApiBearerAuth('access-token')
@Controller('water')
export class WaterController {
  constructor(private readonly water: WaterService) {}

  @Get('goal')
  @ApiOperation({ summary: 'Get the daily water goal.' })
  getGoal(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WaterGoalResponseDto> {
    return this.water.getGoal(user.id);
  }

  @Patch('goal')
  @ApiOperation({ summary: 'Set or update the daily water goal.' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateWaterGoalDto,
  ): Promise<WaterGoalResponseDto> {
    return this.water.updateGoal(user.id, dto);
  }

  @Post('logs')
  @ApiOperation({ summary: 'Log a water intake entry.' })
  logWater(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWaterLogDto,
  ): Promise<WaterLogResponseDto> {
    return this.water.logWater(user.id, dto);
  }

  @Delete('logs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a mistaken water log.' })
  async deleteWater(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.water.deleteWater(user.id, id);
  }

  @Get('today')
  @ApiOperation({ summary: 'Get today progress and companion state.' })
  getToday(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WaterTodayResponseDto> {
    return this.water.getToday(user.id);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get chart-ready water history.' })
  getHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: WaterHistoryQueryDto,
  ): Promise<WaterHistoryResponseDto> {
    return this.water.getHistory(user.id, query);
  }
}
