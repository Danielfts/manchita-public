import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from 'src/config/configuration';
import { JwtFromRequestFunction } from 'passport-jwt';
import { Request } from 'express';

const customExtractor = (req: Request) => {
  const bearerExtractor = ExtractJwt.fromAuthHeaderAsBearerToken();
  const queryExtractor = ExtractJwt.fromUrlQueryParameter('token');
  let token: string | null = null;
  token = bearerExtractor(req) || queryExtractor(req);
  return token;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService<IConfiguration>) {
    const jwtConfig = configService.get('jwt', { infer: true });
    super({
      jwtFromRequest: customExtractor,
      ignoreExpiration: false,
      secretOrKey: jwtConfig!.secret,
    });
  }

  validate(payload: Record<string, string>) {
    return { id: payload.sub, username: payload.username };
  }
}
