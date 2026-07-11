import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { CalendarService } from './calendar.service';
import {
  CalendarEventResponseDto,
  CreateCalendarEventDto,
  UpdateCalendarEventDto,
} from './dto/calendar-event.dto';
import {
  CalendarRangeQueryDto,
  CalendarUpcomingQueryDto,
} from './dto/calendar-query.dto';
import { CalendarRangeResponseDto } from './dto/calendar-response.dto';
import { DailyNoteResponseDto, UpsertDailyNoteDto } from './dto/daily-note.dto';

@ApiTags('calendar')
@ApiBearerAuth('access-token')
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Post('events')
  @ApiOperation({ summary: 'Create a calendar event.' })
  createEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCalendarEventDto,
  ): Promise<CalendarEventResponseDto> {
    return this.calendar.createEvent(user.id, dto);
  }

  @Patch('events/:id')
  @ApiOperation({ summary: 'Update a calendar event.' })
  updateEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCalendarEventDto,
  ): Promise<CalendarEventResponseDto> {
    return this.calendar.updateEvent(user.id, id, dto);
  }

  @Delete('events/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a calendar event.' })
  async deleteEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.calendar.deleteEvent(user.id, id);
  }

  @Get()
  @ApiOperation({ summary: 'Get calendar entries for a UTC range.' })
  getRange(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CalendarRangeQueryDto,
  ): Promise<CalendarRangeResponseDto> {
    return this.calendar.getRange(user.id, query);
  }

  @Get('upcoming')
  @ApiOperation({ summary: 'Get upcoming events for the dashboard.' })
  getUpcoming(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CalendarUpcomingQueryDto,
  ): Promise<CalendarEventResponseDto[]> {
    return this.calendar.getUpcoming(user.id, query);
  }

  @Put('notes/:localDate')
  @ApiOperation({ summary: 'Create or update a daily calendar note.' })
  upsertNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('localDate') localDate: string,
    @Body() dto: UpsertDailyNoteDto,
  ): Promise<DailyNoteResponseDto> {
    return this.calendar.upsertNote(user.id, localDate, dto);
  }

  @Delete('notes/:localDate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a daily calendar note.' })
  async deleteNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('localDate') localDate: string,
  ): Promise<void> {
    await this.calendar.deleteNote(user.id, localDate);
  }
}
