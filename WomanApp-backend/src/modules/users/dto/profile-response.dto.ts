import { ApiProperty } from '@nestjs/swagger';
import { UnitSystem } from '@prisma/client';

export class ProfileResponseDto {
  @ApiProperty({ required: false, nullable: true })
  displayName!: string | null;

  @ApiProperty({ required: false, nullable: true, example: '1996-04-12' })
  dateOfBirth!: string | null;

  @ApiProperty()
  avgCycleLength!: number;

  @ApiProperty()
  avgPeriodLength!: number;

  @ApiProperty({ required: false, nullable: true })
  heightCm!: number | null;

  @ApiProperty({ required: false, nullable: true })
  weightKg!: number | null;

  @ApiProperty()
  timezone!: string;

  @ApiProperty({ enum: UnitSystem })
  unitSystem!: UnitSystem;

  @ApiProperty()
  locale!: string;
}
