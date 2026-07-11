import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsISO8601, IsOptional, IsString } from 'class-validator';

export class CreateSymptomLogDto {
  @ApiProperty({ example: 'ab8fdcf0-0e7b-4c3a-b1d8-32d1f7cf2f7f' })
  @IsString()
  clientGeneratedId!: string;

  @ApiPropertyOptional({ example: '2026-07-06T09:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  occurredAt?: string;

  @ApiProperty({ type: String, isArray: true, example: ['headache'] })
  @IsArray()
  @IsString({ each: true })
  tags!: string[];
}
