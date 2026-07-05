import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({
    description: 'Google-issued ID token (verified server-side).',
  })
  @IsString()
  @MinLength(1)
  idToken!: string;
}
