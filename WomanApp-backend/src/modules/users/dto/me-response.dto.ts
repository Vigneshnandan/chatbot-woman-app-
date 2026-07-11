import { ApiProperty } from '@nestjs/swagger';
import { UserStatus } from '@prisma/client';
import { ProfileResponseDto } from './profile-response.dto';

export class MeResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({ type: ProfileResponseDto })
  profile!: ProfileResponseDto;
}
