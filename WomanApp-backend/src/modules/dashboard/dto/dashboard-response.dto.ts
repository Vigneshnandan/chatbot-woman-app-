import { ApiProperty } from '@nestjs/swagger';

export class DashboardCardErrorDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  message!: string;
}

export class DashboardCardResponseDto {
  @ApiProperty()
  key!: string;

  @ApiProperty()
  availableFromPhase!: number;

  @ApiProperty({ type: Object, nullable: true })
  data!: Record<string, unknown> | null;

  @ApiProperty({ type: DashboardCardErrorDto, nullable: true })
  error!: DashboardCardErrorDto | null;
}

export class DashboardResponseDto {
  @ApiProperty()
  generatedAt!: string;

  @ApiProperty({ type: DashboardCardResponseDto, isArray: true })
  cards!: DashboardCardResponseDto[];
}
