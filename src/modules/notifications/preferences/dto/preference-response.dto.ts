import { ApiProperty } from '@nestjs/swagger';
import { QuietHoursPolicy } from '@prisma/client';

export class PreferenceResponseDto {
  @ApiProperty({ example: 'water_reminder' })
  category!: string;

  @ApiProperty({ description: 'Human-readable label for admin/debug UIs.' })
  label!: string;

  @ApiProperty()
  enabled!: boolean;

  @ApiProperty({ required: false, nullable: true })
  frequencyMinutes!: number | null;

  @ApiProperty({ example: '22:00' })
  quietHoursStart!: string;

  @ApiProperty({ example: '07:00' })
  quietHoursEnd!: string;

  @ApiProperty({ enum: QuietHoursPolicy })
  quietHoursPolicy!: QuietHoursPolicy;
}
