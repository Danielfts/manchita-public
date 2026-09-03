import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User, UserRole } from './user/entities/user.entity';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from './config/configuration';
import { PASSWORD_SALT_ROUNDS } from './shared';

@Injectable()
export class AppService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly config: ConfigService<IConfiguration>,
  ) {}

  async onApplicationBootstrap() {
    console.log('Application has been bootstrapped!!!');
    const rootExists = await this.userRepository.exists({
      where: { ldapUsername: 'root' },
    });

    console.debug('Root exists: ' + rootExists);

    if (!rootExists) {
      const password = this.config.get('bootstrap', {
        infer: true,
      })!.rootPassword;
      const hashedPassword = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
      const rootUser = this.userRepository.create({
        ldapUsername: 'root',
        givenName: 'Root',
        lastName: 'User',
        email: 'root@manchita.com',
        program: 'System',
        semester: 0,
        password: hashedPassword,
        role: UserRole.ROOT,
      });
      await this.userRepository.save(rootUser);
    }
  }
  getHello(): string {
    return 'Hello World!';
  }
}
