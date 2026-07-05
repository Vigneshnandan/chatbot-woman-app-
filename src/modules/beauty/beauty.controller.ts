import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { BeautyService } from './beauty.service';
import {
  CreateProductPurchaseDto,
  CreateRoutineCompletionDto,
  CreateRoutineDto,
  CreateRoutineStepDto,
} from './dto/beauty.dto';

@ApiTags('beauty')
@ApiBearerAuth('access-token')
@Controller('beauty')
export class BeautyController {
  constructor(private readonly beauty: BeautyService) {}

  @Post('routines')
  @ApiOperation({ summary: 'Create a beauty routine.' })
  createRoutine(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRoutineDto,
  ): Promise<unknown> {
    return this.beauty.createRoutine(user.id, dto);
  }

  @Get('routines')
  @ApiOperation({ summary: 'List routines.' })
  listRoutines(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.beauty.listRoutines(user.id);
  }

  @Post('routines/:id/steps')
  @ApiOperation({ summary: 'Add or update a routine step.' })
  addStep(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreateRoutineStepDto,
  ): Promise<unknown> {
    return this.beauty.addStep(user.id, id, dto);
  }

  @Post('routines/:id/completions')
  @ApiOperation({ summary: 'Log routine completion.' })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreateRoutineCompletionDto,
  ): Promise<unknown> {
    return this.beauty.completeRoutine(user.id, id, dto);
  }

  @Post('products/purchases')
  @ApiOperation({
    summary: 'Log product purchase and schedule repurchase reminder.',
  })
  purchase(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductPurchaseDto,
  ): Promise<unknown> {
    return this.beauty.logProductPurchase(user.id, dto);
  }
}
