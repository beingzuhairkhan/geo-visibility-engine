import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) { super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'), issuer: 'pilgrim-geo', audience: 'pilgrim-geo-api' }); }
  validate(payload: any) { if (payload.typ !== 'access' || !payload.sub || !payload.role) throw new UnauthorizedException(); return payload; }
}
