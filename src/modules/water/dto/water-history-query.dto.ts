import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';

export enum WaterHistoryRange {
  daily = 'daily',
  weekly = 'weekly',
  monthly = 'monthly',
}

export class WaterHistoryQueryDto {
  @ApiProperty({ enum: WaterHistoryRange })
  @IsEnum(WaterHistoryRange)
  range!: WaterHistoryRange;
}
