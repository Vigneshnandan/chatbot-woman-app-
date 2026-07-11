import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import {
  CreateJournalEntryDto,
  JournalEntryResponseDto,
  UpdateJournalEntryDto,
} from './dto/journal-entry.dto';
import {
  JournalListQueryDto,
  JournalSearchQueryDto,
} from './dto/journal-query.dto';
import {
  JournalUnlockResponseDto,
  SetJournalPinDto,
  VerifyJournalPinDto,
} from './dto/journal-lock.dto';
import { JournalLockService } from './journal-lock.service';
import { JournalService } from './journal.service';

@ApiTags('journal')
@ApiBearerAuth('access-token')
@Controller('journal')
export class JournalController {
  constructor(
    private readonly journal: JournalService,
    private readonly locks: JournalLockService,
  ) {}

  @Post('lock')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set or replace the Journal PIN.' })
  setPin(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetJournalPinDto,
  ): Promise<void> {
    return this.locks.setPin(user.id, dto);
  }

  @Post('unlock')
  @ApiOperation({
    summary: 'Verify the Journal PIN and receive an unlock token.',
  })
  unlock(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyJournalPinDto,
  ): Promise<JournalUnlockResponseDto> {
    return this.locks.verifyPin(user.id, dto);
  }

  @Post('entries')
  @ApiOperation({
    summary: 'Create a private journal entry (requires unlock).',
  })
  async createEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Body() dto: CreateJournalEntryDto,
  ): Promise<JournalEntryResponseDto> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    return this.journal.createEntry(user.id, dto);
  }

  @Get('entries')
  @ApiOperation({ summary: 'List journal entries after unlock.' })
  async listEntries(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Query() query: JournalListQueryDto,
  ): Promise<JournalEntryResponseDto[]> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    return this.journal.listEntries(user.id, query);
  }

  @Get('entries/:id')
  @ApiOperation({ summary: 'Read one journal entry after unlock.' })
  async getEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Param('id') id: string,
  ): Promise<JournalEntryResponseDto> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    return this.journal.getEntry(user.id, id);
  }

  @Patch('entries/:id')
  @ApiOperation({ summary: 'Update a journal entry (requires unlock).' })
  async updateEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateJournalEntryDto,
  ): Promise<JournalEntryResponseDto> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    return this.journal.updateEntry(user.id, id, dto);
  }

  @Delete('entries/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a journal entry (requires unlock).' })
  async deleteEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Param('id') id: string,
  ): Promise<void> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    await this.journal.deleteEntry(user.id, id);
  }

  @Get('search')
  @ApiOperation({ summary: 'Full-text search journal entries after unlock.' })
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-journal-unlock-token') unlockToken: string | undefined,
    @Query() query: JournalSearchQueryDto,
  ): Promise<JournalEntryResponseDto[]> {
    await this.locks.assertUnlocked(user.id, unlockToken);
    return this.journal.search(user.id, query);
  }
}
