import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './user/entities/user.entity';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AppService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async onApplicationBootstrap() {
    console.log('Application has been bootstrapped!!!');
    const rootExists = await this.userRepository.exists({
      where: { ldapUsername: 'root' },
    });

    console.debug('Root exists: ' + rootExists);

    if (!rootExists) {
      const password = 'rootpassword';
      const hashedPassword = bcrypt.hashSync(password, 10);
      const rootUser = this.userRepository.create({
        ldapUsername: 'root',
        givenName: 'Root',
        lastName: 'User',
        email: 'root@manchita.com',
        program: 'System',
        semester: 0,
        password: hashedPassword, // TODO: use a more secure password
      });
      await this.userRepository.save(rootUser);
    }
  }
  getHello(): string {
    return 'Hello World!';
  }
}
