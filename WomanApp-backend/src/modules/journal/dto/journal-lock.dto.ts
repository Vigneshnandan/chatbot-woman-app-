import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class SetJournalPinDto {
  @ApiProperty({ example: '493827' })
  @IsString()
  @Matches(/^\d{4,12}$/)
  pin!: string;
}

export class VerifyJournalPinDto {
  @ApiProperty({ example: '493827' })
  @IsString()
  @Matches(/^\d{4,12}$/)
  pin!: string;
}

export class JournalUnlockResponseDto {
  unlockToken!: string;
  expiresAt!: string;
}
