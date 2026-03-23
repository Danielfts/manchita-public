import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from 'src/config/configuration';
import { Request } from 'express';
import { AuthService } from '../auth.service';

const customExtractor = (req: Request) => {
  const bearerExtractor = ExtractJwt.fromAuthHeaderAsBearerToken();
  const queryExtractor = ExtractJwt.fromUrlQueryParameter('token');
  let token: string | null = null;
  token = bearerExtractor(req) || queryExtractor(req);
  return token;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService<IConfiguration>,
    private authService: AuthService,
  ) {
    const jwtConfig = configService.get('jwt', { infer: true });
    super({
      jwtFromRequest: customExtractor,
      ignoreExpiration: false,
      secretOrKey: jwtConfig!.secret,
    });
  }

  async validate(payload: Record<string, string>) {
    const userData = {
      id: payload.sub,
      username: payload.username,
      role: payload.role,
    };
    const exists = await this.authService.userExists(userData.id);
    if (!exists) {
      throw new UnauthorizedException();
    }
    return userData;
  }
}
