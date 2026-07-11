import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { DietService } from './diet.service';
import {
  CreateMealLogDto,
  CreateWeightLogDto,
  UpdateCalorieGoalDto,
} from './dto/diet.dto';

@ApiTags('diet')
@ApiBearerAuth('access-token')
@Controller()
export class DietController {
  constructor(private readonly diet: DietService) {}

  @Patch('diet/goal')
  @ApiOperation({ summary: 'Set daily calorie goal.' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCalorieGoalDto,
  ): Promise<unknown> {
    return this.diet.updateGoal(user.id, dto);
  }

  @Post('diet/meals')
  @ApiOperation({ summary: 'Log a meal.' })
  logMeal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMealLogDto,
  ): Promise<unknown> {
    return this.diet.logMeal(user.id, dto);
  }

  @Get('diet/today')
  @ApiOperation({ summary: 'Get today diet summary.' })
  today(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.diet.today(user.id);
  }

  @Post('weight/logs')
  @ApiOperation({ summary: 'Log weight.' })
  logWeight(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWeightLogDto,
  ): Promise<unknown> {
    return this.diet.logWeight(user.id, dto);
  }

  @Get('weight/history')
  @ApiOperation({ summary: 'Get weight history.' })
  weightHistory(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.diet.weightHistory(user.id);
  }

  @Get('diet/bmi')
  @ApiOperation({
    summary: 'Compute BMI from profile height and latest weight.',
  })
  bmi(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.diet.getBmi(user.id);
  }
}
