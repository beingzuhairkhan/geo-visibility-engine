import { Body, Controller, Get, Headers, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsArray, IsString, ArrayMaxSize, MinLength } from 'class-validator';
import { CollectionService } from './collection.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';

class RunCollectionDto { @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MinLength(4, { each: true }) queries: string[]; }
@Controller('collection') @UseGuards(JwtAuthGuard, RolesGuard)
export class CollectionController {
  constructor(private collection: CollectionService) {}
  @Post('run') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ANALYST) run(@Body() dto: RunCollectionDto, @Headers('idempotency-key') key?: string) { return this.collection.enqueue([...new Set(dto.queries.map((q) => q.trim()).filter(Boolean))], key); }
  @Get('jobs/:id') async job(@Param('id') id: string) { const result = await this.collection.jobStatus(id); if (!result) throw new NotFoundException('Collection job not found'); return result; }
  @Get('runs') runs(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listRuns(Number(page) || 1, Number(limit) || 25); }
  @Get('signals') signals(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listSignals(Number(page) || 1, Number(limit) || 25); }
}
