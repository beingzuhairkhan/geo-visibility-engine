import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { IsArray, IsString, ArrayMaxSize, MinLength } from 'class-validator';
import { CollectionService } from './collection.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';

class RunCollectionDto { @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MinLength(4, { each: true }) queries: string[]; }
@Controller('collection') @UseGuards(JwtAuthGuard, RolesGuard)
export class CollectionController {
  constructor(private collection: CollectionService) {}
  @Post('run') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ANALYST) run(@Body() dto: RunCollectionDto) { return this.collection.run([...new Set(dto.queries.map((q) => q.trim()).filter(Boolean))]); }
  @Get('runs') runs(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listRuns(Number(page) || 1, Number(limit) || 25); }
  @Get('signals') signals(@Query('page') page = '1', @Query('limit') limit = '25') { return this.collection.listSignals(Number(page) || 1, Number(limit) || 25); }
}
