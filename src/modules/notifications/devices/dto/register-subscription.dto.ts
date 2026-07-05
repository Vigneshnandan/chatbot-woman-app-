import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, MinLength, ValidateNested } from 'class-validator';

class PushSubscriptionKeysDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  p256dh!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  auth!: string;
}

/** Matches the standard browser `PushSubscription.toJSON()` shape. */
export class RegisterSubscriptionDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  endpoint!: string;

  @ApiProperty({ type: PushSubscriptionKeysDto })
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys!: PushSubscriptionKeysDto;
}
