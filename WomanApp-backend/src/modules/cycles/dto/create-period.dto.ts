import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FlowIntensity } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID, Matches } from 'class-validator';

export class CreatePeriodDto {
  @ApiProperty({ example: '2026-07-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate!: string;

  @ApiPropertyOptional({ example: '2026-07-05' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string;

  @ApiProperty({ enum: FlowIntensity, example: FlowIntensity.medium })
  @IsEnum(FlowIntensity)
  flowIntensity!: FlowIntensity;

  @ApiProperty({ example: 'c8bc7a56-9ab6-44d8-9ec5-cd4e5f2f76a2' })
  @IsUUID()
  clientGeneratedId!: string;
}
