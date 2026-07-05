import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

export class CalendarRangeQueryDto {
  @ApiProperty({ example: '2026-07-01T00:00:00.000Z' })
  @IsISO8601()
  from!: string;

  @ApiProperty({ example: '2026-07-31T23:59:59.999Z' })
  @IsISO8601()
  to!: string;
}

export class CalendarUpcomingQueryDto {
  @ApiProperty({ example: '2026-07-06T00:00:00.000Z', required: false })
  from?: string;
}
