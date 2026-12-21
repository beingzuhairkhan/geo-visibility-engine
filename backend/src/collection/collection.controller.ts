import { Body, Controller, Get, Headers, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsArray, IsString, ArrayMaxSize, MinLength, MaxLength, IsOptional, IsIn } from 'class-validator';
import { CollectionService } from './collection.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';

const SOURCES = ['serper', 'serpapi', 'google', 'bing', 'youtube', 'amazon', 'google_trends', 'google_news', 'instagram_popular', 'instagram_profile'];
class RunCollectionDto { @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MinLength(4, { each: true }) @MaxLength(500, { each: true }) queries: string[]; @IsOptional() @IsArray() @ArrayMaxSize(8) @IsIn(SOURCES, { each: true }) sources?: string[]; }
@Controller('collection') @UseGuards(JwtAuthGuard, RolesGuard)
export class CollectionController {
  constructor(private collection: CollectionService) {}
  @Post('run') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) run(@Body() dto: RunCollectionDto, @Headers('idempotency-key') key?: string) { return this.collection.enqueue([...new Set(dto.queries.map((q) => q.trim()).filter(Boolean))], [...new Set(dto.sources?.length ? dto.sources : ['serper'])], key); }
  @Get('jobs/:id') async job(@Param('id') id: string) { const result = await this.collection.jobStatus(id); if (!result) throw new NotFoundException('Collection job not found'); return result; }
  @Post('runs/:id/retry') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async retry(@Param('id') id: string) { const result = await this.collection.retryJob(id); if (!result) throw new NotFoundException('Collection job not found'); return result; }
  @Get('runs') runs(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listRuns(Number(page) || 1, Number(limit) || 25); }
  @Get('signals') signals(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listSignals(Number(page) || 1, Number(limit) || 25); }
}
