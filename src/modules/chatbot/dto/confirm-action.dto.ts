import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export enum ChatbotActionDecision {
  confirm = 'confirm',
  reject = 'reject',
}

export class ConfirmActionDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  actionId!: string;

  @ApiProperty({ enum: ChatbotActionDecision })
  @IsEnum(ChatbotActionDecision)
  decision!: ChatbotActionDecision;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}
