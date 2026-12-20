import { Body, Controller, Get, NotFoundException, Param, Post, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { ScheduledTaskService } from './scheduled-task.service';
import { ScheduledTaskName } from './scheduled-task.schema';

class UpdateScheduleDto {
  @IsString() @MinLength(5) @MaxLength(100) cronExpression: string;
  @IsString() @MinLength(1) @MaxLength(100) timeZone: string;
  @IsBoolean() enabled: boolean;
}

@Controller('schedules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
export class ScheduledTaskController {
  constructor(private readonly schedules: ScheduledTaskService) {}

  @Get()
  list() { return this.schedules.list(); }

  @Put(':task')
  update(@Param('task') task: string, @Body() input: UpdateScheduleDto) {
    if (!this.schedules.isTaskName(task)) throw new NotFoundException('Schedule not found');
    return this.schedules.update(task as ScheduledTaskName, input);
  }

  @Post(':task/run')
  runNow(@Param('task') task: string) {
    if (!this.schedules.isTaskName(task)) throw new NotFoundException('Schedule not found');
    return this.schedules.runNow(task as ScheduledTaskName);
  }
}
