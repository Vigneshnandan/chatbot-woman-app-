import { ApiProperty } from '@nestjs/swagger';

export type CycleDayClassification =
  | 'logged_period'
  | 'predicted_period'
  | 'fertile_window'
  | 'ovulation_day'
  | 'none';

export type CyclePhase = 'menstrual' | 'follicular' | 'ovulation' | 'luteal';

export class CalendarDayDto {
  @ApiProperty({ example: '2026-07-01' })
  date!: string;

  @ApiProperty({
    enum: [
      'logged_period',
      'predicted_period',
      'fertile_window',
      'ovulation_day',
      'none',
    ],
  })
  classification!: CycleDayClassification;
}

export class CalendarResponseDto {
  @ApiProperty({ example: '2026-07' })
  month!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ example: 5, nullable: true })
  currentCycleDay!: number | null;

  @ApiProperty({
    enum: ['menstrual', 'follicular', 'ovulation', 'luteal'],
    nullable: true,
  })
  currentPhase!: CyclePhase | null;

  @ApiProperty({ type: CalendarDayDto, isArray: true })
  days!: CalendarDayDto[];
}
