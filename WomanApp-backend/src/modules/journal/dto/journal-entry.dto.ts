import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JournalEntryType } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateJournalEntryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientGeneratedId!: string;

  @ApiProperty({ enum: JournalEntryType })
  @IsEnum(JournalEntryType)
  entryType!: JournalEntryType;

  @ApiProperty({ example: '2026-07-06T20:30:00.000Z' })
  @IsISO8601()
  occurredAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  content?: string;

  @ApiPropertyOptional({ type: String, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  gratitudeItems?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  moodTag?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoKey?: string;
}

export class UpdateJournalEntryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  content?: string | null;

  @ApiPropertyOptional({ type: String, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  gratitudeItems?: string[] | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  moodTag?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoKey?: string | null;
}

export class JournalEntryResponseDto {
  id!: string;
  clientGeneratedId!: string;
  entryType!: JournalEntryType;
  occurredAt!: string;
  content!: string | null;
  gratitudeItems!: string[] | null;
  moodTag!: string | null;
  photoKey!: string | null;
  createdAt!: string;
  updatedAt!: string;
}
