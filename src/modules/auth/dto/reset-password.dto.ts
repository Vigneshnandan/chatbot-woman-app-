import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsStrongPassword, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({
    description: 'The single-use token from the reset email/link.',
  })
  @IsString()
  @MinLength(1)
  token!: string;

  @ApiProperty({ example: 'N3wStr0ng!Passw0rd' })
  @IsStrongPassword({
    minLength: 8,
    minLowercase: 1,
    minUppercase: 1,
    minNumbers: 1,
    minSymbols: 0,
  })
  newPassword!: string;
}
