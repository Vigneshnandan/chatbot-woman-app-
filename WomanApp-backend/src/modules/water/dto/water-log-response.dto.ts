import { ApiProperty } from '@nestjs/swagger';

export class WaterLogResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  clientGeneratedId!: string;

  @ApiProperty()
  amountMl!: number;

  @ApiProperty()
  displayValue!: number;

  @ApiProperty({ example: 'ml' })
  displayUnit!: string;

  @ApiProperty()
  occurredAt!: string;

  @ApiProperty()
  createdAt!: string;
}
