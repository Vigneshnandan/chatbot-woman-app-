import { ApiProperty } from '@nestjs/swagger';
import { ExerciseIntensity } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateExerciseLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty()
  @IsISO8601()
  occurredAt!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(80)
  type!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  durationMinutes!: number;

  @ApiProperty({ enum: ExerciseIntensity })
  @IsEnum(ExerciseIntensity)
  intensity!: ExerciseIntensity;
}

export class UpsertStepLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-06' })
  @IsString()
  localDate!: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  steps!: number;
}
