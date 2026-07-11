import { ApiProperty } from '@nestjs/swagger';
import { SyncModuleKey, SyncOperationKey } from './sync-batch.dto';

export class SyncBatchItemErrorDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  message!: string;
}

export class SyncBatchItemResultDto {
  @ApiProperty({ enum: SyncModuleKey })
  module!: SyncModuleKey;

  @ApiProperty({ enum: SyncOperationKey })
  op!: SyncOperationKey;

  @ApiProperty({ format: 'uuid' })
  clientGeneratedId!: string;

  @ApiProperty()
  success!: boolean;

  @ApiProperty({ type: Object, nullable: true })
  record!: Record<string, unknown> | null;

  @ApiProperty({ type: SyncBatchItemErrorDto, nullable: true })
  error!: SyncBatchItemErrorDto | null;
}

export class SyncBatchResponseDto {
  @ApiProperty({ type: SyncBatchItemResultDto, isArray: true })
  results!: SyncBatchItemResultDto[];
}
