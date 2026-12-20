import { Body, Controller, ForbiddenException, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Throttle } from '@nestjs/throttler';

class LoginDto { @IsEmail() email: string; @IsString() @MinLength(12) password: string; }
class RegisterDto extends LoginDto { @IsString() @MinLength(2) name: string; }
const cookieOptions = (secure: boolean) => ({ httpOnly: true, secure, sameSite: secure ? 'none' as const : 'strict' as const, path: '/api/auth', maxAge: 30 * 86400000 });
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  private setRefresh(res: Response, token: string) { res.cookie('refresh_token', token, cookieOptions(process.env.NODE_ENV === 'production')); }
  private setCsrf(res: Response) { const value = randomBytes(32).toString('hex'); res.cookie('csrf_token', value, { ...cookieOptions(process.env.NODE_ENV === 'production'), httpOnly: false }); return value; }
  private checkCsrf(req: Request) { const cookie = req.cookies?.csrf_token as string | undefined; const header = req.headers['x-csrf-token']; if (typeof header !== 'string' || !cookie || cookie.length !== header.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) throw new ForbiddenException('CSRF check failed'); return cookie; }
  @Get('csrf') csrf(@Req() req: Request, @Res({ passthrough: true }) res: Response) { const csrfToken = req.cookies?.csrf_token ?? this.setCsrf(res); return { csrfToken }; }
  @Post('register') @Throttle({ default: { limit: 5, ttl: 60000 } }) async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) { const result = await this.auth.register(dto); this.setRefresh(res, result.refreshToken); const csrfToken = this.setCsrf(res); return { accessToken: result.accessToken, user: result.user, csrfToken }; }
  @Post('login') @Throttle({ default: { limit: 5, ttl: 60000 } }) async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) { const result = await this.auth.login(dto.email, dto.password); this.setRefresh(res, result.refreshToken); const csrfToken = this.setCsrf(res); return { accessToken: result.accessToken, user: result.user, csrfToken }; }
  @Post('refresh') @Throttle({ default: { limit: 10, ttl: 60000 } }) async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) { const csrfToken = this.checkCsrf(req); const token = req.cookies?.refresh_token as string | undefined; if (!token) return this.auth.refresh(''); const result = await this.auth.refresh(token); this.setRefresh(res, result.refreshToken); return { accessToken: result.accessToken, user: result.user, csrfToken }; }
  @Post('logout') async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) { this.checkCsrf(req); await this.auth.logout(req.cookies?.refresh_token); res.clearCookie('refresh_token', cookieOptions(process.env.NODE_ENV === 'production')); res.clearCookie('csrf_token', cookieOptions(process.env.NODE_ENV === 'production')); return { ok: true }; }
  @Post('logout-all') @UseGuards(JwtAuthGuard) async logoutAll(@Req() req: any, @Res({ passthrough: true }) res: Response) { this.checkCsrf(req); await this.auth.logoutForUser(req.user.sub); res.clearCookie('refresh_token', cookieOptions(process.env.NODE_ENV === 'production')); res.clearCookie('csrf_token', cookieOptions(process.env.NODE_ENV === 'production')); return { ok: true }; }
  @Get('me') @UseGuards(JwtAuthGuard) me(@Req() req: any) { return this.auth.me(req.user.sub); }
}
