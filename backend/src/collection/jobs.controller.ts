import { Controller, Get, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { CollectionService } from './collection.service';

@Controller() @UseGuards(JwtAuthGuard, RolesGuard)
export class JobsController {
  constructor(private collection: CollectionService) {}
  @Get('jobs') jobs(@Query('page') page = '1', @Query('limit') limit = '25', @Query('state') state = 'active') { return this.collection.listJobs(Number(page), Number(limit), state); }
  @Get('jobs/:id') async job(@Param('id') id: string) { const value = await this.collection.jobStatus(id); if (!value) throw new NotFoundException('Job not found'); return value; }
  @Post('jobs/:id/retry') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async retry(@Param('id') id: string) { const value = await this.collection.retryJob(id); if (!value) throw new NotFoundException('Job not found'); return value; }
  @Post('jobs/:id/cancel') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async cancel(@Param('id') id: string) { const value = await this.collection.cancelJob(id); if (!value) throw new NotFoundException('Job not found'); return value; }
  @Post('jobs/:id/resume') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async resume(@Param('id') id: string) { const value = await this.collection.resumeJob(id); if (!value) throw new NotFoundException('Job not found'); return value; }
  @Get('pipeline/runs') runs(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listRuns(Number(page), Number(limit)); }
}

@Controller('signals') @UseGuards(JwtAuthGuard)
export class SignalsController {
  constructor(private collection: CollectionService) {}
  @Get() list(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listSignals(Number(page), Number(limit)); }
  @Get(':id') async get(@Param('id') id: string) { const value = await this.collection.getSignal(id); if (!value) throw new NotFoundException('Signal not found'); return value; }
}
