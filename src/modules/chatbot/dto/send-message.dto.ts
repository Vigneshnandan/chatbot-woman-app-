import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class SendMessageDto {
  @ApiProperty({ minLength: 1, maxLength: 2_000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2_000)
  content!: string;
}
