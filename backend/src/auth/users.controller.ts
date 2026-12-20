import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsEnum, IsString, MinLength } from 'class-validator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, RolesGuard } from './roles.guard';
import { UserRole } from './auth.schemas';
import { AuthService } from './auth.service';

class CreateUserDto { @IsEmail() email: string; @IsString() @MinLength(2) name: string; @IsEnum(UserRole) role: UserRole; }
class RoleDto { @IsEnum(UserRole) role: UserRole; }
class StatusDto { @IsBoolean() active: boolean; }
class ChangePasswordDto { @IsString() currentPassword: string; @IsString() @MinLength(12) newPassword: string; }
class SetupPasswordDto { @IsString() setupToken: string; @IsString() @MinLength(12) password: string; }

@Controller('users') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
export class UsersController {
  constructor(private auth: AuthService) {}
  @Get() list() { return this.auth.listUsers(); }
  @Post() create(@Body() body: CreateUserDto, @Req() req: any) { return this.auth.createUser(body, req.user.sub, req.user.role); }
  @Patch(':id/role') @Roles(UserRole.SUPER_ADMIN) role(@Param('id') id: string, @Body() body: RoleDto, @Req() req: any) { return this.auth.setRole(id, body.role, req.user.sub); }
  @Patch(':id/status') status(@Param('id') id: string, @Body() body: StatusDto, @Req() req: any) { return this.auth.setActive(id, body.active, req.user.sub, req.user.sub === id); }
}

@Controller('auth') @UseGuards(JwtAuthGuard)
export class PasswordController {
  constructor(private auth: AuthService) {}
  @Post('change-password') change(@Req() req: any, @Body() body: ChangePasswordDto) { return this.auth.changePassword(req.user.sub, body.currentPassword, body.newPassword); }
}

@Controller('auth')
export class AccountSetupController {
  constructor(private auth: AuthService) {}
  @Post('reset-password') @Throttle({ default: { limit: 5, ttl: 60000 } }) reset(@Body() body: SetupPasswordDto) { return this.auth.activateWithSetupToken(body.setupToken, body.password); }
}
