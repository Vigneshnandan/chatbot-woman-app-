import { ApiProperty } from '@nestjs/swagger';
import { UnitSystem } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsIanaTimezone } from '../../../common/validators/is-iana-timezone.decorator';

export class UpdateProfileDto {
  @ApiProperty({ required: false, example: 'Jane' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiProperty({ required: false, example: '1996-04-12' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateOfBirth?: Date;

  @ApiProperty({
    required: false,
    minimum: 10,
    maximum: 90,
    description:
      'Average cycle length in days, used by the prediction engine (Phase 5).',
  })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(90)
  avgCycleLength?: number;

  @ApiProperty({ required: false, minimum: 1, maximum: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(15)
  avgPeriodLength?: number;

  @ApiProperty({ required: false, example: 165.5 })
  @IsOptional()
  @Type(() => Number)
  @Min(50)
  @Max(272)
  heightCm?: number;

  @ApiProperty({ required: false, example: 60.2 })
  @IsOptional()
  @Type(() => Number)
  @Min(20)
  @Max(500)
  weightKg?: number;

  @ApiProperty({
    required: false,
    example: 'Asia/Kolkata',
    description: 'Auto-detected client-side; editable here.',
  })
  @IsOptional()
  @IsIanaTimezone()
  timezone?: string;

  @ApiProperty({ required: false, enum: UnitSystem })
  @IsOptional()
  @IsEnum(UnitSystem)
  unitSystem?: UnitSystem;

  @ApiProperty({ required: false, example: 'en-US' })
  @IsOptional()
  @IsString()
  @MaxLength(35)
  locale?: string;
}
