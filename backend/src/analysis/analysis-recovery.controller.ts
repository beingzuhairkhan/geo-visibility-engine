import { Controller, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { AnalysisRecoveryScheduler } from './analysis-recovery.scheduler';

@Controller('analysis/recovery')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AnalysisRecoveryController {
  constructor(private readonly recovery: AnalysisRecoveryScheduler) {}

  @Post('run')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
  run() { return this.recovery.recover(); }

  @Post('retry-failed')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
  retryFailed(@Query('limit') limit = '500') { return this.recovery.retryFailed(Number(limit)); }
}
