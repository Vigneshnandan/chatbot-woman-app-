import { ApiProperty } from '@nestjs/swagger';
import { FlowIntensity, LogSource } from '@prisma/client';

export class PeriodResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-01T00:00:00.000Z' })
  startDate!: string;

  @ApiProperty({
    required: false,
    nullable: true,
    example: '2026-07-05T23:59:59.999Z',
  })
  endDate!: string | null;

  @ApiProperty({ enum: FlowIntensity })
  flowIntensity!: FlowIntensity;

  @ApiProperty({ enum: LogSource })
  source!: LogSource;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}
