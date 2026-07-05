import { ApiProperty } from '@nestjs/swagger';

export class WaterGoalResponseDto {
  @ApiProperty()
  goalMl!: number;

  @ApiProperty()
  displayValue!: number;

  @ApiProperty({ example: 'ml' })
  displayUnit!: string;
}
