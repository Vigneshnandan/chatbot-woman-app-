import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateSymptomDto {
  @ApiProperty({ example: '2026-07-05T00:00:00.000Z' })
  @IsDateString()
  occurredAt!: string;

  @ApiProperty({ example: ['cramps', 'fatigue'], isArray: true, type: String })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  tags!: string[];

  @ApiProperty({ example: '0e2ec478-4d63-43f6-9c76-99b6c6e1b8fa' })
  @IsUUID()
  clientGeneratedId!: string;
}
