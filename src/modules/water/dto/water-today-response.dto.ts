import { ApiProperty } from '@nestjs/swagger';
import { WaterCompanionState } from '../gamification/water-gamification.service';

export class WaterTodayResponseDto {
  @ApiProperty()
  totalMl!: number;

  @ApiProperty()
  totalDisplayValue!: number;

  @ApiProperty({ example: 'ml' })
  totalDisplayUnit!: string;

  @ApiProperty()
  goalMl!: number;

  @ApiProperty()
  goalDisplayValue!: number;

  @ApiProperty({ example: 'ml' })
  goalDisplayUnit!: string;

  @ApiProperty()
  percentProgress!: number;

  @ApiProperty({ type: Object })
  companion!: WaterCompanionState;
}
