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
import { RefreshToken, RefreshTokenSchema, User, UserSchema } from './auth.schemas';

@Module({ imports: [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: RefreshToken.name, schema: RefreshTokenSchema }]), JwtModule.register({}), PassportModule.register({ defaultStrategy: 'jwt' })], controllers: [AuthController], providers: [AuthService, JwtAuthGuard, JwtStrategy, RolesGuard], exports: [AuthService, JwtAuthGuard, RolesGuard, JwtModule] })
export class AuthModule implements OnModuleInit {
  constructor(private auth: AuthService, private config: ConfigService) {}
  async onModuleInit() { await this.auth.bootstrapAdmin(this.config.get('INITIAL_ADMIN_EMAIL'), this.config.get('INITIAL_ADMIN_PASSWORD')); }
}
