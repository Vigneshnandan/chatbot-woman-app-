import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export enum WaterPresetAmount {
  ml250 = 250,
  ml500 = 500,
}

export class CreateWaterLogDto {
  @ApiProperty({
    required: false,
    enum: WaterPresetAmount,
    example: WaterPresetAmount.ml250,
    description: 'Preset amount in milliliters.',
  })
  @IsOptional()
  @IsEnum(WaterPresetAmount)
  presetAmountMl?: WaterPresetAmount;

  @ApiPropertyOptional({ example: 750, minimum: 1, maximum: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  amountMl?: number;

  @ApiPropertyOptional({ example: '2026-07-06T08:15:00.000Z' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiProperty({ example: 'ab8fdcf0-0e7b-4c3a-b1d8-32d1f7cf2f7f' })
  @IsUUID()
  clientGeneratedId!: string;
}
