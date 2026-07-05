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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { CalendarQueryDto } from './dto/calendar-query.dto';
import { CalendarResponseDto } from './dto/calendar-response.dto';
import { CreatePeriodDto } from './dto/create-period.dto';
import { CreateSymptomDto } from './dto/create-symptom.dto';
import { DeletePeriodDto } from './dto/delete-period.dto';
import { PeriodResponseDto } from './dto/period-response.dto';
import { StatsResponseDto } from './dto/stats-response.dto';
import { SymptomResponseDto } from './dto/symptom-response.dto';
import { UpdatePeriodDto } from './dto/update-period.dto';
import { CyclesService } from './cycles.service';

@ApiTags('cycles')
@ApiBearerAuth('access-token')
@Controller('cycles')
export class CyclesController {
  constructor(private readonly cycles: CyclesService) {}

  @Post('periods')
  @ApiOperation({ summary: 'Create a new period log.' })
  createPeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePeriodDto,
  ): Promise<PeriodResponseDto> {
    return this.cycles.createPeriod(user.id, dto);
  }

  @Patch('periods/:id')
  @ApiOperation({ summary: 'Update an existing period log.' })
  updatePeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePeriodDto,
  ): Promise<PeriodResponseDto> {
    return this.cycles.updatePeriod(user.id, id, dto);
  }

  @Delete('periods/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a period log.' })
  async deletePeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DeletePeriodDto,
  ): Promise<void> {
    await this.cycles.deletePeriod(user.id, id, dto);
  }

  @Post('symptoms')
  @ApiOperation({ summary: 'Create a symptom log.' })
  logSymptoms(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSymptomDto,
  ): Promise<SymptomResponseDto> {
    return this.cycles.logSymptoms(user.id, dto);
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Get the cycle calendar for one month.' })
  getCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CalendarQueryDto,
  ): Promise<CalendarResponseDto> {
    return this.cycles.getCalendar(user.id, query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get cycle history statistics.' })
  getStats(@CurrentUser() user: AuthenticatedUser): Promise<StatsResponseDto> {
    return this.cycles.getStats(user.id);
  }
}
