import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateMoodLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-06T09:00:00.000Z' })
  @IsISO8601()
  occurredAt!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  score!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  emoji?: string;

  @ApiPropertyOptional({ type: String, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  tags?: string[];
}

export class MoodLogResponseDto {
  id!: string;
  clientGeneratedId!: string;
  occurredAt!: string;
  score!: number;
  emoji!: string | null;
  tags!: string[];
  createdAt!: string;
  updatedAt!: string;
}

export class MoodHistoryPointDto {
  date!: string;
  averageScore!: number;
  entries!: number;
}

export class MoodHistoryResponseDto {
  series!: MoodHistoryPointDto[];
}
