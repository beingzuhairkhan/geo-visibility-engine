import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { workspaceScopePlugin } from './workspace-scope';

export enum UserRole { SUPER_ADMIN = 'SUPER_ADMIN', OWNER = 'OWNER', ADMIN = 'ADMIN', MEMBER = 'MEMBER', ANALYST = 'MEMBER', VIEWER = 'VIEWER' }
@Schema({ timestamps: true })
export class User {
  @Prop({ type: Types.ObjectId, ref: 'Workspace', required: true, index: true }) workspaceId: Types.ObjectId;
  @Prop({ required: true, lowercase: true, trim: true, unique: true, index: true }) email: string;
  @Prop({ required: true, select: false }) passwordHash: string;
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ enum: UserRole, default: UserRole.VIEWER, index: true }) role: UserRole;
  @Prop({ default: true, index: true }) active: boolean;
  @Prop({ default: 0, required: true }) authVersion: number;
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ workspaceId: 1, role: 1 });

@Schema({ timestamps: true })
export class Workspace {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true, lowercase: true, unique: true, index: true }) slug: string;
  @Prop({ type: Types.ObjectId, ref: User.name, index: true }) ownerId?: Types.ObjectId;
  @Prop({ default: false }) isPersonal: boolean;
}
export type WorkspaceDocument = HydratedDocument<Workspace>;
export const WorkspaceSchema = SchemaFactory.createForClass(Workspace);

@Schema({ timestamps: true })
export class RefreshToken {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, unique: true, index: true }) jti: string;
  @Prop({ required: true, select: false }) tokenHash: string;
  @Prop({ required: true, index: true }) familyId: string;
  @Prop({ required: true, index: true }) expiresAt: Date;
  @Prop({ default: false, index: true }) revoked: boolean;
  @Prop() replacedBy?: string;
}
export type RefreshTokenDocument = HydratedDocument<RefreshToken>;
export const RefreshTokenSchema = SchemaFactory.createForClass(RefreshToken);
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

@Schema({ timestamps: true })
export class PasswordReset {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true, unique: true, select: false }) tokenHash: string;
  @Prop({ required: true, index: true }) expiresAt: Date;
  @Prop({ default: false, index: true }) used: boolean;
}
export type PasswordResetDocument = HydratedDocument<PasswordReset>;
export const PasswordResetSchema = SchemaFactory.createForClass(PasswordReset);
PasswordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

@Schema({ timestamps: true })
export class AuditLog {
  @Prop({ type: Types.ObjectId, ref: 'Workspace', required: true, index: true }) workspaceId: Types.ObjectId;
  @Prop({ index: true }) actorId?: string;
  @Prop({ required: true, index: true }) action: string;
  @Prop() targetId?: string;
  @Prop({ type: Object }) metadata?: Record<string, unknown>;
}
export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.plugin(workspaceScopePlugin);
