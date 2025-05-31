import { Module } from '@nestjs/common';
import { MedalService } from './medal.service';
import { MedalController } from './medal.controller';
import { Medal } from './entities/medal.entity';
import { UsersMedals } from './entities/users-medals.entity';

@Module({
  imports: [Medal, UsersMedals],
  controllers: [MedalController],
  providers: [MedalService],
})
export class MedalModule {}
