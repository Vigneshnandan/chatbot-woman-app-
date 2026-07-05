import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class UpsertDailyNoteDto {
  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  note!: string;
}

export class DailyNoteResponseDto {
  id!: string;
  localDate!: string;
  note!: string;
  updatedAt!: string;
}
