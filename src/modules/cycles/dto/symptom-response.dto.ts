import { ApiProperty } from '@nestjs/swagger';
import { LogSource } from '@prisma/client';

export class SymptomResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-05T00:00:00.000Z' })
  occurredAt!: string;

  @ApiProperty({ isArray: true, type: String })
  tags!: string[];

  @ApiProperty({ enum: LogSource })
  source!: LogSource;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}
