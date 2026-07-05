import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class CalendarQueryDto {
  @ApiProperty({ example: '2026-07' })
  @Matches(/^\d{4}-\d{2}$/)
  month!: string;
}
