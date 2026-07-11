import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MealType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateCalorieGoalDto {
  @ApiProperty({ minimum: 800, maximum: 6000 })
  @IsInt()
  @Min(800)
  @Max(6000)
  dailyCalorieGoal!: number;
}

export class CreateMealLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-06T13:00:00.000Z' })
  @IsISO8601()
  occurredAt!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(160)
  mealName!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  calories!: number;

  @ApiProperty({ enum: MealType })
  @IsEnum(MealType)
  mealType!: MealType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  proteinG?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  carbsG?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  fatG?: number;
}

export class CreateWeightLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-06T08:00:00.000Z' })
  @IsISO8601()
  occurredAt!: string;

  @ApiProperty({ minimum: 1 })
  @IsNumber()
  @Min(1)
  weightKg!: number;
}
