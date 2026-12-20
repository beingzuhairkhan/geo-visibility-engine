import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';
import { AuditLog, AuditLogSchema, PasswordReset, PasswordResetSchema, RefreshToken, RefreshTokenSchema, User, UserSchema, Workspace, WorkspaceSchema } from './auth.schemas';
import { AccountSetupController, AuditLogsController, PasswordController, UsersController, WorkspacesController } from './users.controller';

@Module({ imports: [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: Workspace.name, schema: WorkspaceSchema }, { name: RefreshToken.name, schema: RefreshTokenSchema }, { name: PasswordReset.name, schema: PasswordResetSchema }, { name: AuditLog.name, schema: AuditLogSchema }]), JwtModule.register({}), PassportModule.register({ defaultStrategy: 'jwt' })], controllers: [AuthController, UsersController, PasswordController, AccountSetupController, AuditLogsController, WorkspacesController], providers: [AuthService, JwtAuthGuard, JwtStrategy, RolesGuard], exports: [AuthService, JwtAuthGuard, JwtStrategy, RolesGuard, JwtModule, MongooseModule] })
export class AuthModule implements OnModuleInit {
  constructor(private auth: AuthService, private config: ConfigService) {}
  async onModuleInit() { await this.auth.bootstrapAdmin(this.config.get('INITIAL_ADMIN_EMAIL'), this.config.get('INITIAL_ADMIN_PASSWORD')); }
}
