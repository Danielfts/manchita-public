import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityService } from './activity.service';
import { ActivityController } from './activity.controller';
import { ViewActivitySession } from './entities/view-activity-session.entity';
import { User } from 'src/user/entities/user.entity';
import { SupervisionService } from 'src/user/supervision.service';

@Module({
  imports: [TypeOrmModule.forFeature([ViewActivitySession, User])],
  controllers: [ActivityController],
  providers: [ActivityService, SupervisionService],
})
export class ActivityModule {}
