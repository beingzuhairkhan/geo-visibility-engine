import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { RefreshToken, RefreshTokenDocument, User, UserDocument, UserRole } from './auth.schemas';

@Injectable()
export class AuthService {
  constructor(@InjectModel(User.name) private users: Model<UserDocument>, @InjectModel(RefreshToken.name) private tokens: Model<RefreshTokenDocument>, private jwt: JwtService) {}
  async bootstrapAdmin(email?: string, password?: string) {
    if (!email || !password || password.length < 12) return;
    if (await this.users.exists({ email: email.toLowerCase() })) return;
    try { await this.users.create({ email, name: 'Administrator', passwordHash: await bcrypt.hash(password, 12), role: UserRole.SUPER_ADMIN }); } catch (error: any) { if (error?.code !== 11000) throw error; }
  }
  async register(input: { email: string; password: string; name: string }) {
    const enabled = process.env.REGISTRATION_ENABLED === 'true';
    if (!enabled) throw new ForbiddenException('Registration is disabled');
    const user = await this.users.create({ ...input, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), role: UserRole.VIEWER });
    return this.issue(user);
  }
  async login(email: string, password: string) {
    const user = await this.users.findOne({ email: email.toLowerCase(), active: true }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Invalid email or password');
    return this.issue(user);
  }
  private async issue(user: UserDocument, familyId: string = randomUUID()) {
    const jti = randomUUID();
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role, typ: 'access' }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m', issuer: 'pilgrim-geo', audience: 'pilgrim-geo-api' });
    const refreshToken = await this.jwt.signAsync({ sub: user.id, jti, familyId, typ: 'refresh' }, { secret: process.env.JWT_REFRESH_SECRET, expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d', issuer: 'pilgrim-geo', audience: 'pilgrim-geo-refresh' });
    const decoded = this.jwt.decode(refreshToken) as { exp: number };
    await this.tokens.create({ userId: user._id, jti, familyId, tokenHash: await bcrypt.hash(refreshToken, 12), expiresAt: new Date(decoded.exp * 1000) });
    return { accessToken, refreshToken, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
  }
  async refresh(token: string) {
    let payload: any;
    try { payload = await this.jwt.verifyAsync(token, { secret: process.env.JWT_REFRESH_SECRET, issuer: 'pilgrim-geo', audience: 'pilgrim-geo-refresh' }); } catch { throw new UnauthorizedException('Invalid refresh token'); }
    if (payload.typ !== 'refresh' || !payload.jti || !Types.ObjectId.isValid(payload.sub)) throw new UnauthorizedException('Invalid refresh token');
    const record = await this.tokens.findOne({ jti: payload.jti }).select('+tokenHash');
    if (!record || record.revoked) { await this.tokens.updateMany({ familyId: payload.familyId }, { $set: { revoked: true } }); throw new UnauthorizedException('Refresh token reuse detected'); }
    if (!(await bcrypt.compare(token, record.tokenHash))) { await this.tokens.updateMany({ familyId: payload.familyId }, { $set: { revoked: true } }); throw new UnauthorizedException('Invalid refresh token'); }
    const claimed = await this.tokens.findOneAndUpdate({ _id: record._id, revoked: false }, { $set: { revoked: true } }, { new: false });
    if (!claimed) { await this.tokens.updateMany({ familyId: payload.familyId }, { $set: { revoked: true } }); throw new UnauthorizedException('Refresh token reuse detected'); }
    const user = await this.users.findOne({ _id: record.userId, active: true });
    if (!user) throw new UnauthorizedException('Account is unavailable');
    return this.issue(user, record.familyId);
  }
  async logout(token?: string) {
    if (!token) return;
    try { const payload: any = await this.jwt.verifyAsync(token, { secret: process.env.JWT_REFRESH_SECRET, issuer: 'pilgrim-geo', audience: 'pilgrim-geo-refresh' }); await this.tokens.updateMany({ familyId: payload.familyId }, { $set: { revoked: true } }); } catch { /* logout remains idempotent */ }
  }
  async logoutForUser(id: string) { await this.tokens.updateMany({ userId: id }, { $set: { revoked: true } }); }
  async me(id: string) { const user = await this.users.findById(id); if (!user || !user.active) throw new UnauthorizedException(); return { id: user.id, email: user.email, name: user.name, role: user.role }; }
}
