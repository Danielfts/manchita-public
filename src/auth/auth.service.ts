import { Injectable, NotFoundException } from '@nestjs/common';
import { UserService } from 'src/user/user.service';
import * as bcrypt from 'bcrypt';
import { User } from 'src/user/entities/user.entity';
import RequestWithUser from './interfaces/request-with-user';
import { JwtService } from '@nestjs/jwt';
import { IConfiguration } from 'src/config/configuration';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AuthService {
  constructor(
    private userService: UserService,
    private jwtService: JwtService,
    private readonly configService: ConfigService<IConfiguration>,
  ) {}

  async validateUser(username: string, password: string) {
    try {
      const user = await this.userService.findUserByUsername(username);
      const passwordValid = bcrypt.compareSync(password, user.password);
      if (user && passwordValid) {
        const result: Partial<User> = { ...user };
        delete result.password;
        return result;
      }
      return null;
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        console.error(error);
        return null;
      } else {
        throw error;
      }
    }
  }

  /**
   * Checks if a user exists in the system.
   * @param userId - The unique identifier of the user to check
   * @returns Promise<boolean> - True if the user exists, false otherwise
   */
  async userExists(userId: string): Promise<boolean> {
    const userExists = await this.userService.checkIfExists(userId);
    return userExists;
  }

  login(req: RequestWithUser) {
    const payload = {
      username: req.user.ldapUsername,
      sub: req.user.id,
      role: req.user.role,
    };
    const jwtConfig = this.configService.get('jwt', { infer: true });
    return {
      token: this.jwtService.sign(payload, {
        privateKey: jwtConfig?.secret,
      }),
    };
  }
}
