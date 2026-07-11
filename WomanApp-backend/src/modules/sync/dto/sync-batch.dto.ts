import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export enum SyncModuleKey {
  water = 'water',
  mood = 'mood',
  period = 'period',
}

export enum SyncOperationKey {
  create = 'create',
  update = 'update',
  upsert = 'upsert',
  delete = 'delete',
}

export class SyncBatchOperationDto {
  @ApiProperty({ enum: SyncModuleKey })
  @IsEnum(SyncModuleKey)
  module!: SyncModuleKey;

  @ApiProperty({ enum: SyncOperationKey })
  @IsEnum(SyncOperationKey)
  op!: SyncOperationKey;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ example: '2026-07-06T09:30:00.000Z' })
  @IsString()
  occurredAt!: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}

export class SyncBatchRequestDto {
  @ApiProperty({ type: SyncBatchOperationDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SyncBatchOperationDto)
  operations!: SyncBatchOperationDto[];
}
