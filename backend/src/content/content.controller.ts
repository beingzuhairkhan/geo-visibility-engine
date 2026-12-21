import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ContentService } from './content.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
class GenerateDraftDto { @IsString() questionGroupId: string; @IsString() @MaxLength(240) title: string; @IsIn(['article', 'faq', 'guide']) format: 'article' | 'faq' | 'guide'; }
class UpdateDraftDto { @IsOptional() @IsString() @MaxLength(240) title?: string; @IsOptional() @IsString() @MaxLength(30000) contentMarkdown?: string; @IsOptional() @IsIn(['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED']) status?: string; }
@Controller('content') @UseGuards(JwtAuthGuard, RolesGuard)
export class ContentController {
  constructor(private content: ContentService) {}
  @Get('opportunities') opportunities() { return this.content.opportunities(); }
  @Get('drafts') list() { return this.content.list(); }
  @Post('generate') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) generate(@Body() body: GenerateDraftDto, @Req() req: any) { return this.content.generate(body, req.user.sub, req.user.workspaceId); }
  @Get('drafts/:id') get(@Param('id') id: string) { return this.content.get(id); }
  @Patch('drafts/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) update(@Param('id') id: string, @Body() body: UpdateDraftDto) { return this.content.update(id, body); }
  @Post('drafts/:id/approve') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) approve(@Param('id') id: string) { return this.content.update(id, { status: 'APPROVED' }); }
}
