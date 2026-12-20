import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, RolesGuard } from './roles.guard';
import { UserRole } from './auth.schemas';
import { AuthService } from './auth.service';

class CreateUserDto { @IsEmail() email: string; @IsString() @MinLength(2) name: string; @IsEnum(UserRole) role: UserRole; }
class UpdateUserDto { @IsOptional() @IsEmail() email?: string; @IsOptional() @IsString() @MinLength(2) name?: string; }
class RoleDto { @IsEnum(UserRole) role: UserRole; }
class StatusDto { @IsBoolean() active: boolean; }
class ChangePasswordDto { @IsString() currentPassword: string; @IsString() @MinLength(12) newPassword: string; }
class SetupPasswordDto { @IsString() setupToken: string; @IsString() @MinLength(12) password: string; }
class ForgotPasswordDto { @IsEmail() email: string; }
class ResetPasswordDto { @IsString() @MinLength(32) token: string; @IsString() @MinLength(12) password: string; }

@Controller('audit-logs') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
export class AuditLogsController {
  constructor(private auth: AuthService) {}
  @Get() list(@Query('page') page = '1', @Query('limit') limit = '25', @Query('actorId') actorId?: string, @Query('action') action?: string, @Query('from') from?: string, @Query('to') to?: string) { return this.auth.listAudit({ page: Number(page), limit: Number(limit), actorId, action, from, to }); }
}

@Controller('users') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
export class UsersController {
  constructor(private auth: AuthService) {}
  @Get() list() { return this.auth.listUsers(); }
  @Post() create(@Body() body: CreateUserDto, @Req() req: any) { return this.auth.createUser(body, req.user.sub, req.user.role, req.user.workspaceId); }
  @Get(':id') get(@Param('id') id: string) { return this.auth.getUser(id); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() req: any) { return this.auth.updateUser(id, body, req.user.sub); }
  @Patch(':id/role') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER) role(@Param('id') id: string, @Body() body: RoleDto, @Req() req: any) { return this.auth.setRole(id, body.role, req.user.sub, req.user.role); }
  @Patch(':id/status') status(@Param('id') id: string, @Body() body: StatusDto, @Req() req: any) { return this.auth.setActive(id, body.active, req.user.sub, req.user.sub === id); }
}

@Controller('workspaces') @UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(private auth: AuthService) {}
  @Get('me') current(@Req() req: any) { return this.auth.getWorkspace(req.user.workspaceId); }
}

@Controller('auth') @UseGuards(JwtAuthGuard)
export class PasswordController {
  constructor(private auth: AuthService) {}
  @Get('sessions') sessions(@Req() req: any) { return this.auth.listSessions(req.user.sub); }
  @Post('sessions/:id/revoke') revokeSession(@Param('id') id: string, @Req() req: any) { return this.auth.revokeSession(req.user.sub, id); }
  @Post('change-password') change(@Req() req: any, @Body() body: ChangePasswordDto) { return this.auth.changePassword(req.user.sub, body.currentPassword, body.newPassword); }
}

@Controller('auth')
export class AccountSetupController {
  constructor(private auth: AuthService) {}
  @Post('forgot-password') @Throttle({ default: { limit: 5, ttl: 60000 } }) forgot(@Body() body: ForgotPasswordDto) { return this.auth.requestPasswordReset(body.email); }
  @Post('reset-password') @Throttle({ default: { limit: 5, ttl: 60000 } }) reset(@Body() body: ResetPasswordDto) { return this.auth.resetPassword(body.token, body.password); }
  @Post('activate-account') @Throttle({ default: { limit: 5, ttl: 60000 } }) activate(@Body() body: SetupPasswordDto) { return this.auth.activateWithSetupToken(body.setupToken, body.password); }
}
