import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { PreferenceResponseDto } from './dto/preference-response.dto';
import { UpdatePreferenceDto } from './dto/update-preference.dto';
import { PreferencesService } from './preferences.service';

@ApiTags('notifications')
@ApiBearerAuth('access-token')
@Controller('notifications/preferences')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get()
  @ApiOperation({
    summary:
      "List every registered notification category with this user's effective preference (defaults merged in).",
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PreferenceResponseDto[]> {
    return this.preferences.listForUser(user.id);
  }

  @Patch()
  @ApiOperation({
    summary:
      "Update one category's on/off, frequency, and quiet-hours settings.",
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferenceDto,
  ): Promise<PreferenceResponseDto> {
    return this.preferences.update(user.id, dto);
  }
}
