import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Session as SessionEntity } from './entities/session.entity';
import { Repository } from 'typeorm';
import { User } from 'src/user/entities/user.entity';

const ACTIVITY_TTL = 60 * 5; //5 minutes

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(SessionEntity)
    private sessionRepository: Repository<SessionEntity>,
  ) {}

  getSecondsDifference = (date1: Date, date2: Date) =>
    Math.floor(Math.abs(date2.getTime() - date1.getTime()) / 1000);

  updateUserActivity(userId: string) {
    void this.sessionRepository.manager.transaction(async (manager) => {
      const user = await manager.findOneOrFail(User, { where: { id: userId } });
      const { id, ldapUsername, givenName, lastName } = user;
      const latestActivity = await manager.findOne(SessionEntity, {
        where: { userId },
      });
      const currentTime = new Date();
      console.debug(currentTime);
      const sessionActivity = this.sessionRepository.create({
        userId: id,
        ldapUsername,
        givenName,
        lastName,
        totalActiveSeconds: '0',
      });
      if (latestActivity !== null) {
        const lastTime = latestActivity.createdAt;
        const lastTotalTime = BigInt(latestActivity.totalActiveSeconds);
        const difference = this.getSecondsDifference(currentTime, lastTime);
        let newTotalSeconds = BigInt('0');
        newTotalSeconds += lastTotalTime;
        if (difference <= ACTIVITY_TTL) {
          newTotalSeconds += BigInt(difference);
        }
        void (await manager.remove(latestActivity));
        sessionActivity.totalActiveSeconds = newTotalSeconds.toString();
      }
      void (await manager.save(sessionActivity));
      return;
    });
  }
}
