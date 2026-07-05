import { ApiPropertyOptional } from '@nestjs/swagger';
import { FlowIntensity } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID, Matches } from 'class-validator';

export class UpdatePeriodDto {
  @ApiPropertyOptional({ example: '2026-07-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-07-05' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string;

  @ApiPropertyOptional({ enum: FlowIntensity })
  @IsOptional()
  @IsEnum(FlowIntensity)
  flowIntensity?: FlowIntensity;

  @ApiPropertyOptional({
    example: '3e5e2a54-14c1-4e2f-b09d-7f2e3d8b6d18',
    description:
      'Accepted for offline-sync idempotency, but the period id in the URL is the authoritative identity.',
  })
  @IsOptional()
  @IsUUID()
  clientGeneratedId?: string;
}
