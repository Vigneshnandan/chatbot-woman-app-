import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class DeletePeriodDto {
  @ApiPropertyOptional({
    example: 'a074c1c8-4bc9-4b9c-96b4-0ac7d7d8d8df',
    description: 'Accepted for offline-sync idempotency.',
  })
  @IsOptional()
  @IsUUID()
  clientGeneratedId?: string;
}
