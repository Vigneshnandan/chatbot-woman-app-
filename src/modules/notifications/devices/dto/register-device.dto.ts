import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RegisterDeviceDto {
  @ApiProperty({
    description: 'FCM registration token from the Android client.',
  })
  @IsString()
  @MinLength(1)
  fcmToken!: string;
}
