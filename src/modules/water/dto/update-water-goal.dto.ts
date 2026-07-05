import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { WATER_GOAL_MAX_ML, WATER_GOAL_MIN_ML } from '../water.constants';

export class UpdateWaterGoalDto {
  @ApiProperty({
    example: 2200,
    minimum: WATER_GOAL_MIN_ML,
    maximum: WATER_GOAL_MAX_ML,
  })
  @Type(() => Number)
  @IsInt()
  @Min(WATER_GOAL_MIN_ML)
  @Max(WATER_GOAL_MAX_ML)
  goalMl!: number;
}
