import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { CreateExerciseLogDto, UpsertStepLogDto } from './dto/fitness.dto';
import { FitnessService } from './fitness.service';

@ApiTags('fitness')
@ApiBearerAuth('access-token')
@Controller('fitness')
export class FitnessController {
  constructor(private readonly fitness: FitnessService) {}

  @Post('exercise/logs')
  @ApiOperation({ summary: 'Log manual exercise.' })
  logExercise(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExerciseLogDto,
  ): Promise<unknown> {
    return this.fitness.logExercise(user.id, dto);
  }

  @Put('steps')
  @ApiOperation({
    summary: 'Create or update manual step count for a local day.',
  })
  upsertSteps(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertStepLogDto,
  ): Promise<unknown> {
    return this.fitness.upsertSteps(user.id, dto);
  }

  @Get('trends')
  @ApiOperation({ summary: 'Get fitness trends.' })
  trends(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.fitness.trends(user.id);
  }
}
