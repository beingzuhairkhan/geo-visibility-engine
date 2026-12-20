import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { VisibilityService } from './visibility.service';
@Controller('visibility') @UseGuards(JwtAuthGuard, RolesGuard)
export class VisibilityController {
  constructor(private visibility: VisibilityService) {}
  @Post('run') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ANALYST) run() { return this.visibility.run(); }
  @Get('runs') history() { return this.visibility.history(); }
  @Get('results') results(@Query('runId') runId?: string) { return this.visibility.resultsFor(runId); }
  @Get('share-of-voice') share(@Query('runId') runId?: string) { return this.visibility.share(runId); }
}
