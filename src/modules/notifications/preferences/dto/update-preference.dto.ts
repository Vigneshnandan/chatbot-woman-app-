import { ApiProperty } from '@nestjs/swagger';
import { QuietHoursPolicy } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { IsLocalTimeString } from '../../../../common/validators/is-local-time-string.decorator';

export class UpdatePreferenceDto {
  @ApiProperty({ example: 'water_reminder' })
  @IsString()
  category!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  frequencyMinutes?: number;

  @ApiProperty({ required: false, example: '22:00' })
  @IsOptional()
  @IsLocalTimeString()
  quietHoursStart?: string;

  @ApiProperty({ required: false, example: '07:00' })
  @IsOptional()
  @IsLocalTimeString()
  quietHoursEnd?: string;

  @ApiProperty({ required: false, enum: QuietHoursPolicy })
  @IsOptional()
  @IsEnum(QuietHoursPolicy)
  quietHoursPolicy?: QuietHoursPolicy;
}
