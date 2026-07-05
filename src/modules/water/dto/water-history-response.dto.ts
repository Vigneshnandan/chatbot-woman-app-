import { ApiProperty } from '@nestjs/swagger';

export class WaterHistoryPointDto {
  @ApiProperty()
  bucketStart!: string;

  @ApiProperty()
  totalMl!: number;

  @ApiProperty()
  displayValue!: number;

  @ApiProperty({ example: 'ml' })
  displayUnit!: string;
}

export class WaterHistoryResponseDto {
  @ApiProperty({ example: 'daily' })
  range!: string;

  @ApiProperty({ type: WaterHistoryPointDto, isArray: true })
  series!: WaterHistoryPointDto[];
}
