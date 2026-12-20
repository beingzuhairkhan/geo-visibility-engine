import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { AuditLog, AuditLogDocument, PasswordReset, PasswordResetDocument, RefreshToken, RefreshTokenDocument, User, UserDocument, UserRole, Workspace, WorkspaceDocument } from './auth.schemas';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from './workspace-scope';

@Injectable()
export class AuthService {
  constructor(@InjectModel(User.name) private users: Model<UserDocument>, @InjectModel(Workspace.name) private workspaces: Model<WorkspaceDocument>, @InjectModel(RefreshToken.name) private tokens: Model<RefreshTokenDocument>, @InjectModel(PasswordReset.name) private resets: Model<PasswordResetDocument>, @InjectModel(AuditLog.name) private audit: Model<AuditLogDocument>, @InjectConnection() private connection: Connection, private jwt: JwtService, private config: ConfigService) {}
  async bootstrapAdmin(email?: string, password?: string) {
    const workspaceId = new Types.ObjectId(DEFAULT_WORKSPACE_ID);
    await this.workspaces.updateOne({ _id: workspaceId }, { $setOnInsert: { name: 'Default Workspace', slug: 'default', isPersonal: false } }, { upsert: true });
    let admin = await this.users.findOne({ role: UserRole.SUPER_ADMIN });
    if (email && password && password.length >= 12) {
      admin = await this.users.findOne({ email: email.toLowerCase() });
      if (!admin) {
        try {
          admin = await this.users.create({ email, name: 'Administrator', passwordHash: await bcrypt.hash(password, 12), role: UserRole.SUPER_ADMIN, workspaceId });
        } catch (error: any) { if (error?.code !== 11000) throw error; admin = await this.users.findOne({ email: email.toLowerCase() }); }
      }
    }
    if (admin) {
      if (!admin.workspaceId) await this.users.updateOne({ _id: admin._id }, { $set: { workspaceId } });
      await this.workspaces.updateOne({ _id: workspaceId }, { $set: { ownerId: admin._id } });
    }
    await this.users.updateMany({ workspaceId: { $exists: false } }, { $set: { workspaceId } });
    await this.connection.collection('users').updateMany({ role: 'ANALYST' }, { $set: { role: UserRole.MEMBER }, $inc: { authVersion: 1 } });
    const legacyCollections = [
      'auditlogs', 'brands', 'competitors', 'products', 'collectedsignals', 'collectionruns',
      'signalobservations', 'pipelineexecutions', 'questiongroups', 'questionoccurrences',
      'questiongrouphistories', 'contentdrafts', 'contentopportunities', 'benchmarkquestions',
      'visibilityruns', 'visibilityresults', 'scheduledtasks', 'providerconfigurations',
    ];
    const database = this.connection.db;
    if (!database) throw new Error('MongoDB is unavailable during workspace migration');
    const availableCollections = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map((collection) => collection.name));
    for (const name of legacyCollections) {
      if (!availableCollections.has(name)) continue;
      const collection = this.connection.collection(name);
      await collection.updateMany({ workspaceId: { $exists: false } }, { $set: { workspaceId } });
      const indexes = await collection.indexes();
      for (const index of indexes) {
        if (index.name !== '_id_' && index.unique && !('workspaceId' in index.key)) await collection.dropIndex(index.name!);
      }
    }
  }
  async register(input: { email: string; password: string; name: string }) {
    const enabled = process.env.REGISTRATION_ENABLED === 'true';
    if (!enabled) throw new ForbiddenException('Registration is disabled');
    const workspaceId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    await this.workspaces.create({ _id: workspaceId, name: `${input.name.trim()}'s workspace`, slug: `personal-${randomUUID()}`, ownerId: userId, isPersonal: true });
    const user = await this.users.create({ _id: userId, workspaceId, ...input, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), role: UserRole.OWNER });
    return this.issue(user);
  }
  async login(email: string, password: string) {
    const user = await this.users.findOne({ email: email.toLowerCase(), active: true }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Invalid email or password');
    await this.audit.create({ workspaceId: user.workspaceId, actorId: user.id, action: 'auth.login' });
    return this.issue(user);
  }
  private async issue(user: UserDocument, familyId: string = randomUUID()) {
    const jti = randomUUID();
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role, workspaceId: String(user.workspaceId), ver: user.authVersion ?? 0, typ: 'access' }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as JwtSignOptions['expiresIn'], issuer: 'pilgrim-geo', audience: 'pilgrim-geo-api' });
    const refreshToken = await this.jwt.signAsync({ sub: user.id, jti, familyId, typ: 'refresh' }, { secret: process.env.JWT_REFRESH_SECRET, expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as JwtSignOptions['expiresIn'], issuer: 'pilgrim-geo', audience: 'pilgrim-geo-refresh' });
    const decoded = this.jwt.decode(refreshToken) as { exp: number };
    await this.tokens.create({ userId: user._id, jti, familyId, tokenHash: await bcrypt.hash(refreshToken, 12), expiresAt: new Date(decoded.exp * 1000) });
    return { accessToken, refreshToken, user: { id: user.id, email: user.email, name: user.name, role: user.role, workspaceId: String(user.workspaceId) } };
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
  async listSessions(userId: string) { return this.tokens.find({ userId }).select('_id familyId expiresAt revoked createdAt').sort({ createdAt: -1 }).limit(100).lean(); }
  async revokeSession(userId: string, sessionId: string) {
    if (!Types.ObjectId.isValid(sessionId)) throw new NotFoundException('Session not found');
    const result = await this.tokens.updateOne({ _id: sessionId, userId }, { $set: { revoked: true } });
    if (!result.matchedCount) throw new NotFoundException('Session not found');
    await this.users.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
    await this.audit.create({ actorId: userId, action: 'auth.session_revoked', targetId: sessionId }); return { ok: true };
  }
  async me(id: string) { const user = await this.users.findOne({ _id: id, ...WorkspaceContext.filter() }); if (!user || !user.active) throw new UnauthorizedException(); return { id: user.id, email: user.email, name: user.name, role: user.role, workspaceId: String(user.workspaceId) }; }

  async listUsers() { return this.users.find(WorkspaceContext.filter() ?? {}).select('email name role active workspaceId createdAt updatedAt').sort({ createdAt: -1 }).limit(500).lean(); }
  async listAudit(input: { page?: number; limit?: number; actorId?: string; action?: string; from?: string; to?: string }) {
    const page = Math.min(10000, Math.max(1, Math.floor(input.page || 1)));
    const limit = Math.min(100, Math.max(1, Math.floor(input.limit || 25)));
    const filter: Record<string, unknown> = {};
    if (input.actorId) filter.actorId = input.actorId;
    if (input.action) filter.action = input.action.slice(0, 100);
    if (input.from || input.to) { const createdAt: Record<string, Date> = {}; if (input.from) createdAt.$gte = new Date(input.from); if (input.to) createdAt.$lte = new Date(input.to); filter.createdAt = createdAt; }
    const [items, total] = await Promise.all([this.audit.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), this.audit.countDocuments(filter)]);
    return { items, total, page, limit };
  }
  async recordSensitiveAction(actorId: string, action: string, targetId?: string, metadata?: Record<string, unknown>) {
    await this.audit.create({ actorId, action: action.slice(0, 100), targetId, metadata });
  }
  async getUser(id: string) { if (!Types.ObjectId.isValid(id)) throw new NotFoundException('User not found'); const user = await this.users.findOne({ _id: id, ...WorkspaceContext.filter() }).select('email name role active workspaceId createdAt updatedAt').lean(); if (!user) throw new NotFoundException('User not found'); return user; }
  async updateUser(id: string, input: { email?: string; name?: string }, actorId: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('User not found');
    const changes: Record<string, string> = {}; if (input.email) changes.email = input.email.toLowerCase(); if (input.name) changes.name = input.name.trim();
    const user = await this.users.findOneAndUpdate({ _id: id, ...WorkspaceContext.filter() }, { $set: changes }, { new: true, runValidators: true }).select('email name role active workspaceId');
    if (!user) throw new NotFoundException('User not found');
    await this.audit.create({ actorId, action: 'user.updated', targetId: id, metadata: { fields: Object.keys(changes) } }); return user;
  }
  async createUser(input: { email: string; name: string; role: UserRole }, actorId: string, actorRole: UserRole, workspaceId: string) {
    if (input.role === UserRole.SUPER_ADMIN && actorRole !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only a super-admin may create a super-admin');
    if (input.role === UserRole.OWNER && actorRole !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only a platform admin may assign workspace ownership');
    if (!Types.ObjectId.isValid(workspaceId)) throw new ForbiddenException('Workspace membership is required');
    const rawToken = randomBytes(32).toString('base64url');
    const user = await this.users.create({ workspaceId, email: input.email.toLowerCase(), name: input.name.trim(), role: input.role, passwordHash: await bcrypt.hash(randomBytes(48).toString('hex'), 12), active: false });
    await this.resets.create({ userId: user._id, tokenHash: createHash('sha256').update(rawToken).digest('hex'), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    await this.audit.create({ actorId, action: 'user.invited', targetId: user.id, metadata: { role: user.role } });
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role, active: user.active, workspaceId: String(user.workspaceId) }, setupToken: rawToken, expiresInSeconds: 86400 };
  }
  async setRole(id: string, role: UserRole, actorId: string, actorRole: UserRole) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('User not found');
    if (role === UserRole.SUPER_ADMIN && actorRole !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only a platform admin may assign platform access');
    if (role === UserRole.OWNER && actorRole !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only a platform admin may assign workspace ownership');
    const user = await this.users.findOneAndUpdate({ _id: id, ...WorkspaceContext.filter() }, { $set: { role } }, { new: true }).select('email name role active workspaceId');
    if (!user) throw new NotFoundException('User not found');
    await this.tokens.updateMany({ userId: id }, { $set: { revoked: true } }); await this.users.updateOne({ _id: id }, { $inc: { authVersion: 1 } });
    await this.audit.create({ actorId, action: 'user.role_changed', targetId: id, metadata: { role } }); return user;
  }
  async setActive(id: string, active: boolean, actorId: string, self: boolean) {
    if (self && !active) throw new BadRequestException('You cannot deactivate your own account');
    const user = await this.users.findOneAndUpdate({ _id: id, ...WorkspaceContext.filter() }, { $set: { active } }, { new: true }).select('email name role active workspaceId');
    if (!user) throw new NotFoundException('User not found');
    if (!active) { await this.tokens.updateMany({ userId: id }, { $set: { revoked: true } }); await this.users.updateOne({ _id: id }, { $inc: { authVersion: 1 } }); }
    await this.audit.create({ actorId, action: active ? 'user.activated' : 'user.deactivated', targetId: id }); return user;
  }
  async changePassword(id: string, currentPassword: string, newPassword: string) {
    const user = await this.users.findOne({ _id: id, ...WorkspaceContext.filter() }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw new UnauthorizedException('Current password is invalid');
    user.passwordHash = await bcrypt.hash(newPassword, 12); user.authVersion += 1; await user.save(); await this.logoutForUser(id);
    await this.audit.create({ actorId: id, action: 'auth.password_changed' }); return { ok: true };
  }
  async activateWithSetupToken(token: string, password: string) {
    if (token.length < 32) throw new UnauthorizedException('Invalid or expired setup token');
    const hash = createHash('sha256').update(token).digest('hex');
    const reset = await this.resets.findOneAndUpdate({ tokenHash: hash, used: false, expiresAt: { $gt: new Date() } }, { $set: { used: true } }, { new: true });
    if (!reset) throw new UnauthorizedException('Invalid or expired setup token');
    const user = await this.users.findById(reset.userId);
    if (!user) throw new UnauthorizedException('Account is unavailable');
    await this.users.updateOne({ _id: reset.userId }, { $set: { passwordHash: await bcrypt.hash(password, 12), active: true } });
    await this.audit.create({ workspaceId: user.workspaceId, actorId: String(reset.userId), action: 'auth.account_activated' }); return { ok: true };
  }
  async requestPasswordReset(email: string) {
    const generic = { ok: true, message: 'If the account exists, reset instructions will be sent.' };
    const user = await this.users.findOne({ email: email.toLowerCase(), active: true });
    if (!user) return generic;
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.resets.updateMany({ userId: user._id, used: false }, { $set: { used: true } });
    await this.resets.create({ userId: user._id, tokenHash, expiresAt: new Date(Date.now() + 60 * 60 * 1000), used: false });
    const webUrl = this.config.get<string>('WEB_URL') ?? this.config.get<string>('FRONTEND_URL') ?? '';
    const link = `${webUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const host = this.config.get<string>('SMTP_HOST');
    const from = this.config.get<string>('SMTP_FROM');
    if (host && from) {
      const transport = nodemailer.createTransport({ host, port: Number(this.config.get('SMTP_PORT') ?? 587), secure: Number(this.config.get('SMTP_PORT') ?? 587) === 465, auth: this.config.get('SMTP_USER') ? { user: this.config.get('SMTP_USER'), pass: this.config.get('SMTP_PASSWORD') } : undefined });
      await transport.sendMail({ from, to: user.email, subject: 'Reset your password', text: `Use this link within one hour: ${link}` });
    } else if (this.config.get('NODE_ENV') === 'development') {
      console.info(`Development password reset link for ${user.email}: ${link}`);
    }
    await this.audit.create({ workspaceId: user.workspaceId, actorId: user.id, action: 'auth.password_reset_requested' });
    return generic;
  }
  async resetPassword(token: string, password: string) {
    if (token.length < 32) throw new UnauthorizedException('Invalid or expired reset token');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const reset = await this.resets.findOneAndUpdate({ tokenHash, used: false, expiresAt: { $gt: new Date() } }, { $set: { used: true } }, { new: true });
    if (!reset) throw new UnauthorizedException('Invalid or expired reset token');
    const user = await this.users.findById(reset.userId);
    if (!user) throw new UnauthorizedException('Account is unavailable');
    await this.users.updateOne({ _id: reset.userId }, { $set: { passwordHash: await bcrypt.hash(password, 12) } });
    await this.users.updateOne({ _id: reset.userId }, { $inc: { authVersion: 1 } });
    await this.logoutForUser(String(reset.userId));
    await this.audit.create({ workspaceId: user.workspaceId, actorId: String(reset.userId), action: 'auth.password_reset' });
    return { ok: true };
  }

  async getWorkspace(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Workspace not found');
    const workspace = await this.workspaces.findById(id).lean();
    if (!workspace) throw new NotFoundException('Workspace not found');
    return workspace;
  }
}
