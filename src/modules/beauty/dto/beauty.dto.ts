import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RoutineCategory } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateRoutineDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: RoutineCategory })
  @IsEnum(RoutineCategory)
  category!: RoutineCategory;

  @ApiPropertyOptional({ example: '20:30' })
  @IsOptional()
  @IsString()
  reminderLocalTime?: string;
}

export class CreateRoutineStepDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  stepOrder!: number;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;
}

export class CreateRoutineCompletionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty()
  @IsISO8601()
  occurredAt!: string;
}

export class CreateProductPurchaseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(160)
  productName!: string;

  @ApiProperty()
  @IsISO8601()
  occurredAt!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  estimatedDurationDays!: number;
}
