import {
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Body,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { extractRequestContext } from '../auth/auth.utils';
import { AccountLifecycleService } from './account-lifecycle.service';
import { DeleteAccountResponseDto } from './dto/delete-account-response.dto';
import { MeResponseDto } from './dto/me-response.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth('access-token')
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly lifecycle: AccountLifecycleService,
  ) {}

  @Get('me')
  @ApiOperation({
    summary: 'Get the current account, combined with its profile.',
  })
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<MeResponseDto> {
    return this.users.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({
    summary:
      'Update onboarding profile fields (alias of PATCH /users/me/profile).',
  })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('me/profile')
  @ApiOperation({ summary: 'Get onboarding profile fields.' })
  getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProfileResponseDto> {
    return this.users.getProfile(user.id);
  }

  @Patch('me/profile')
  @ApiOperation({ summary: 'Update onboarding profile fields.' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    return this.users.updateProfile(user.id, dto);
  }

  @Delete('me')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Self-service account deletion: immediate soft-delete + session revocation, hard purge scheduled per the configured SLA.',
  })
  async deleteMe(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<DeleteAccountResponseDto> {
    const { purgeScheduledFor } = await this.lifecycle.requestDeletion(
      user.id,
      extractRequestContext(req),
    );
    return {
      message: 'Account scheduled for deletion.',
      purgeScheduledFor: purgeScheduledFor.toISOString(),
    };
  }

  @Get('me/export')
  @ApiOperation({
    summary:
      "Queue and return a full JSON export of the account's data. Pass " +
      'x-journal-unlock-token to include journal entries (otherwise that ' +
      'section is present but omitted, matching the journal lock elsewhere).',
  })
  exportMe(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') journalUnlockToken: string | undefined,
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    return this.lifecycle.exportData(
      user.id,
      extractRequestContext(req),
      journalUnlockToken,
    );
  }
}
