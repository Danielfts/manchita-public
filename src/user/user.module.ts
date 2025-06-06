import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { Medal } from 'src/medal/entities/medal.entity';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Medal, UsersMedals])],
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
