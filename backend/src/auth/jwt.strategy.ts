import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { User, UserDocument } from './auth.schemas';
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, @InjectModel(User.name) private users: Model<UserDocument>) { super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'), issuer: 'pilgrim-geo', audience: 'pilgrim-geo-api' }); }
  async validate(payload: any) {
    if (payload.typ !== 'access' || !Types.ObjectId.isValid(payload.sub) || !payload.role) throw new UnauthorizedException();
    const user = await this.users.findById(payload.sub).select('role active authVersion workspaceId').lean();
    if (!user || !user.active || user.authVersion !== payload.ver || user.role !== payload.role || !user.workspaceId) throw new UnauthorizedException('Access token was revoked');
    return { ...payload, workspaceId: String(user.workspaceId), role: user.role };
  }
}
