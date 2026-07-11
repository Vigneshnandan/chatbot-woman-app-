import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { DevicesService } from './devices.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { RegisterSubscriptionDto } from './dto/register-subscription.dto';

@ApiTags('notifications')
@ApiBearerAuth('access-token')
@Controller('notifications')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Post('devices')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Register (or refresh) an FCM device token for Android push.',
  })
  registerDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterDeviceDto,
  ): Promise<void> {
    return this.devices.registerDevice(user.id, dto);
  }

  @Post('subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Register (or refresh) a Web Push subscription for browser push.',
  })
  registerSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterSubscriptionDto,
  ): Promise<void> {
    return this.devices.registerSubscription(user.id, dto);
  }
}
