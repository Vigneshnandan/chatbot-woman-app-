import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateConversationDto {
  @ApiPropertyOptional({
    maxLength: 2_000,
    description: 'Optional first user message to seed the conversation.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  initialMessage?: string;
}
