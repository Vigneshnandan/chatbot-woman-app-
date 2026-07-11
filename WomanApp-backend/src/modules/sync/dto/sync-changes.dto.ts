import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class SyncChangeDto {
  @ApiProperty()
  module!: string;

  @ApiProperty()
  op!: string;

  @ApiProperty({ format: 'uuid' })
  clientGeneratedId!: string;

  @ApiProperty()
  occurredAt!: string;

  @ApiProperty()
  updatedAt!: string;

  @ApiProperty({ nullable: true })
  deletedAt!: string | null;

  @ApiProperty({ type: Object })
  payload!: Record<string, unknown>;
}

export class SyncChangesQueryDto {
  @ApiPropertyOptional({ example: '2026-07-06T00:00:00.000Z' })
  @IsOptional()
  @IsString()
  since?: string;
}

export class SyncChangesResponseDto {
  @ApiPropertyOptional({
    example:
      'eyJ1cGRhdGVkQXQiOiIyMDI2LTA3LTA2VDA5OjMwOjAwLjAwMFoiLCJpZCI6ImEifQ',
  })
  nextCursor!: string | null;

  @ApiProperty({ type: SyncChangeDto, isArray: true })
  changes!: SyncChangeDto[];
}
