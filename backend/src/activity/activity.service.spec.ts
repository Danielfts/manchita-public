import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityNotFoundError, In } from 'typeorm';
import { User, UserRole } from 'src/user/entities/user.entity';
import { SupervisionService } from 'src/user/supervision.service';
import { ACTIVITY_TTL_SECONDS, ActivityService } from './activity.service';
import { AppArea, AppView } from './app-view';
import { ViewActivitySession } from './entities/view-activity-session.entity';

describe('ActivityService', () => {
  let service: ActivityService;
  let repo: {
    findOne: jest.Mock;
    save: jest.Mock<Promise<void>, [ViewActivitySession]>;
    create: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let userRepository: { findOne: jest.Mock; findOneOrFail: jest.Mock };
  let rawRows: { view: string; seconds: string; lastSeenAt: Date }[];

  beforeEach(async () => {
    rawRows = [];
    const queryBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockImplementation(() => Promise.resolve(rawRows)),
    };
    repo = {
      findOne: jest.fn(),
      save: jest.fn<Promise<void>, [ViewActivitySession]>(),
      create: jest.fn().mockImplementation((data: object) => ({ ...data })),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };
    userRepository = { findOne: jest.fn(), findOneOrFail: jest.fn() };

    const module = await Test.createTestingModule({
      providers: [
        ActivityService,
        SupervisionService,
        { provide: getRepositoryToken(ViewActivitySession), useValue: repo },
        { provide: getRepositoryToken(User), useValue: userRepository },
      ],
    }).compile();
    service = module.get(ActivityService);
  });

  describe('recordPing', () => {
    it('credits the elapsed time to the open stretch', async () => {
      const lastSeenAt = new Date(Date.now() - 30 * 1000);
      repo.findOne.mockResolvedValue({
        lastSeenAt,
        totalActiveSeconds: '120',
      });

      await service.recordPing('user-1', AppView.PROFILE);

      expect(repo.create).not.toHaveBeenCalled();
      const [saved] = repo.save.mock.calls[0];
      expect(Number(saved.totalActiveSeconds)).toBe(150);
      expect(saved.lastSeenAt.getTime()).toBeGreaterThan(lastSeenAt.getTime());
    });

    it('opens a new stretch once the idle threshold is passed', async () => {
      repo.findOne.mockResolvedValue({
        lastSeenAt: new Date(Date.now() - (ACTIVITY_TTL_SECONDS + 60) * 1000),
        totalActiveSeconds: '120',
      });

      await service.recordPing('user-1', AppView.PROFILE);

      const [saved] = repo.save.mock.calls[0];
      expect(saved.totalActiveSeconds).toBe('0');
      expect(saved.view).toBe(AppView.PROFILE);
    });

    it('opens the first stretch for a view never visited before', async () => {
      repo.findOne.mockResolvedValue(null);

      await service.recordPing('user-1', AppView.GUIDE_CHAPTER);

      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', view: AppView.GUIDE_CHAPTER },
        }),
      );
      const [saved] = repo.save.mock.calls[0];
      expect(saved.totalActiveSeconds).toBe('0');
    });
  });

  describe('getSummary', () => {
    it('rolls views up into their areas and the grand total', async () => {
      const lastSeenAt = new Date('2026-09-01T10:00:00Z');
      rawRows = [
        { view: AppView.QNA_CHAT, seconds: '600', lastSeenAt },
        { view: AppView.GUIDE_CHAPTER, seconds: '300', lastSeenAt },
        { view: AppView.GUIDE_NEW_GAME, seconds: '60', lastSeenAt },
      ];

      const summary = await service.getSummary('user-1');

      expect(summary.totalSeconds).toBe(960);
      expect(summary.areas[AppArea.GUIDE]).toBe(360);
      expect(summary.areas[AppArea.QNA]).toBe(600);
      expect(summary.areas[AppArea.EXPLORE]).toBe(0);
      expect(summary.views[AppView.GUIDE_CHAPTER]).toBe(300);
      expect(summary.views[AppView.PROFILE]).toBe(0);
      expect(summary.lastActiveAt).toEqual(lastSeenAt);
    });

    it('counts a retired view id towards the total without a bucket', async () => {
      rawRows = [
        {
          view: 'SOME_REMOVED_VIEW',
          seconds: '90',
          lastSeenAt: new Date('2026-09-01T10:00:00Z'),
        },
      ];

      const summary = await service.getSummary('user-1');

      expect(summary.totalSeconds).toBe(90);
      expect(summary.areas[AppArea.OTHER]).toBe(90);
    });

    it('reports zeros for a user that has never been tracked', async () => {
      const summary = await service.getSummary('user-1');

      expect(summary.totalSeconds).toBe(0);
      expect(summary.lastActiveAt).toBeNull();
      expect(summary.views[AppView.QNA_CHAT]).toBe(0);
    });
  });

  describe('getSummaryForActor', () => {
    it('lets ROOT read an ADMIN', async () => {
      userRepository.findOne.mockResolvedValue({ role: UserRole.ROOT });
      userRepository.findOneOrFail.mockResolvedValue({
        id: 'target',
        role: UserRole.ADMIN,
        ldapUsername: 'a',
        givenName: 'A',
        lastName: 'B',
        email: 'a@b.c',
        program: 'X',
        semester: 1,
      });

      const summary = await service.getSummaryForActor('target', 'actor');

      expect(userRepository.findOneOrFail).toHaveBeenCalledWith({
        where: { id: 'target', role: In([UserRole.ADMIN, UserRole.USER]) },
      });
      expect(summary.owner?.role).toBe(UserRole.ADMIN);
    });

    it('404s rather than 403s for a user outside the actor’s rank', async () => {
      userRepository.findOne.mockResolvedValue({ role: UserRole.ADMIN });
      userRepository.findOneOrFail.mockRejectedValue(
        new EntityNotFoundError(User, {}),
      );

      await expect(
        service.getSummaryForActor('another-admin', 'actor'),
      ).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('refuses a plain user outright', async () => {
      userRepository.findOne.mockResolvedValue({ role: UserRole.USER });

      await expect(
        service.getSummaryForActor('target', 'actor'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(userRepository.findOneOrFail).not.toHaveBeenCalled();
    });
  });
});
