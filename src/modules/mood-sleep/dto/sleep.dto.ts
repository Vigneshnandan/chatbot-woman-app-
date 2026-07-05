import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsISO8601, IsUUID, Max, Min } from 'class-validator';

export class CreateSleepLogDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-05T22:30:00.000Z' })
  @IsISO8601()
  bedtime!: string;

  @ApiProperty({ example: '2026-07-06T06:45:00.000Z' })
  @IsISO8601()
  wakeTime!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  quality!: number;
}

export class SleepLogResponseDto {
  id!: string;
  clientGeneratedId!: string;
  bedtime!: string;
  wakeTime!: string;
  quality!: number;
  durationMinutes!: number;
  createdAt!: string;
  updatedAt!: string;
}

export class SleepHistoryPointDto {
  date!: string;
  durationMinutes!: number;
  quality!: number;
}

export class SleepHistoryResponseDto {
  series!: SleepHistoryPointDto[];
}
