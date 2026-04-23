import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityService } from './activity.service';
import { ActivityController } from './activity.controller';
import { ModeActivitySession } from './entities/mode-activity-session.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ModeActivitySession])],
  controllers: [ActivityController],
  providers: [ActivityService],
})
export class ActivityModule {}
