import { ApiProperty } from '@nestjs/swagger';

export class DeleteAccountResponseDto {
  @ApiProperty({ example: 'Account scheduled for deletion.' })
  message!: string;

  @ApiProperty({
    description:
      'UTC instant the hard purge job will run, per the configured SLA.',
  })
  purgeScheduledFor!: string;
}
