import { ApiProperty } from '@nestjs/swagger';

export class StatsResponseDto {
  @ApiProperty({ type: Number, isArray: true })
  cycleLengths!: number[];

  @ApiProperty()
  averageCycleLength!: number;

  @ApiProperty()
  cycleLengthStdDev!: number;

  @ApiProperty({ type: Number, isArray: true })
  periodLengths!: number[];

  @ApiProperty()
  averagePeriodLength!: number;

  @ApiProperty()
  completeCycleCount!: number;
}
