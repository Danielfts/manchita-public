import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { LlmService } from 'src/llm/llm.service';
import { Medal } from 'src/medal/entities/medal.entity';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import { User, UserRole } from 'src/user/entities/user.entity';
import { FindJournalsQueryDto } from './dto/find-journals-query.dto';
import { GameChapterCompletions } from './entities/game-chapter-completions';
import { GameChat } from './entities/game-chat.entity';
import { Game } from './entities/game.entity';
import { GameService } from './game.service';
import { SortOrder } from 'src/shared';
import { SupervisionService } from 'src/user/supervision.service';

/**
 * A chainable query-builder double. Every call is recorded so the tests can
 * assert on the WHERE clauses the service builds — which is where the
 * rank rules for journal visibility are actually enforced.
 */
function createQueryBuilderMock(
  rows: Record<string, unknown>[],
  count: number,
) {
  const calls: { method: string; args: unknown[] }[] = [];
  const builder: Record<string, unknown> = {};
  const chain = (method: string) => {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  };
  [
    'innerJoin',
    'where',
    'andWhere',
    'select',
    'addSelect',
    'orderBy',
    'addOrderBy',
    'limit',
    'offset',
  ].forEach(chain);
  builder.clone = () => ({ getCount: () => Promise.resolve(count) });
  builder.getRawMany = () => Promise.resolve(rows);
  return { builder, calls };
}

function rawRow(overrides: Record<string, unknown> = {}) {
  return {
    game_id: 'game-1',
    game_name: 'Aventura',
    points: 10,
    unlocked_story2_at: null,
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-02T00:00:00Z'),
    user_id: 'user-1',
    ldap_username: 'student',
    given_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@example.com',
    program: 'Diseño',
    semester: 3,
    role: UserRole.USER,
    entry_count: 2,
    completed_chapter_count: 1,
    ...overrides,
  };
}

describe('GameService journal browsing', () => {
  let service: GameService;
  let gameRepository: {
    createQueryBuilder: jest.Mock;
    findOneOrFail: jest.Mock;
  };
  let userRepository: { findOne: jest.Mock };

  const buildService = async () => {
    gameRepository = {
      createQueryBuilder: jest.fn(),
      findOneOrFail: jest.fn(),
    };
    userRepository = { findOne: jest.fn() };

    const noopRepository = {};
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameService,
        SupervisionService,
        { provide: getRepositoryToken(Game), useValue: gameRepository },
        { provide: getRepositoryToken(GameChat), useValue: noopRepository },
        {
          provide: getRepositoryToken(GameChapterCompletions),
          useValue: noopRepository,
        },
        { provide: getRepositoryToken(UsersMedals), useValue: noopRepository },
        { provide: getRepositoryToken(Medal), useValue: noopRepository },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Chapter), useValue: noopRepository },
        { provide: LlmService, useValue: {} },
      ],
    }).compile();

    service = module.get<GameService>(GameService);
  };

  const query = (overrides: Partial<FindJournalsQueryDto> = {}) =>
    Object.assign(new FindJournalsQueryDto(), {
      page: 1,
      sortBy: 'updatedAt' as const,
      sortOrder: SortOrder.DESC,
      onlyWithEntries: false,
      ...overrides,
    });

  beforeEach(async () => {
    await buildService();
  });

  it('lets ROOT read ADMIN and USER journals', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ROOT });
    const { builder, calls } = createQueryBuilderMock([rawRow()], 1);
    gameRepository.createQueryBuilder.mockReturnValue(builder);

    await service.findJournalsForActor(query(), 'actor-id');

    const where = calls.find((call) => call.method === 'where');
    expect(where?.args[1]).toEqual({
      visibleRoles: [UserRole.ADMIN, UserRole.USER],
    });
  });

  it('lets ADMIN read only USER journals', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ADMIN });
    const { builder, calls } = createQueryBuilderMock([], 0);
    gameRepository.createQueryBuilder.mockReturnValue(builder);

    await service.findJournalsForActor(query(), 'actor-id');

    const where = calls.find((call) => call.method === 'where');
    expect(where?.args[1]).toEqual({ visibleRoles: [UserRole.USER] });
  });

  it('refuses a plain USER', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.USER });

    await expect(
      service.findJournalsForActor(query(), 'actor-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(gameRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('reads the actor role from the database, not the request', async () => {
    userRepository.findOne.mockResolvedValue(null);

    await expect(
      service.findJournalsForActor(query(), 'deleted-actor'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('filters out journals with no entries only when asked', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ROOT });

    const withoutFilter = createQueryBuilderMock([], 0);
    gameRepository.createQueryBuilder.mockReturnValue(withoutFilter.builder);
    await service.findJournalsForActor(query(), 'actor-id');
    expect(withoutFilter.calls.some((call) => call.method === 'andWhere')).toBe(
      false,
    );

    const withFilter = createQueryBuilderMock([], 0);
    gameRepository.createQueryBuilder.mockReturnValue(withFilter.builder);
    await service.findJournalsForActor(
      query({ onlyWithEntries: true }),
      'actor-id',
    );
    const andWhere = withFilter.calls.find(
      (call) => call.method === 'andWhere',
    );
    expect(andWhere?.args[0]).toContain('> 0');
  });

  it('maps raw rows onto the summary shape', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ROOT });
    const { builder } = createQueryBuilderMock([rawRow()], 1);
    gameRepository.createQueryBuilder.mockReturnValue(builder);

    const result = await service.findJournalsForActor(query(), 'actor-id');

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      gameId: 'game-1',
      gameName: 'Aventura',
      entryCount: 2,
      completedChapterCount: 1,
      ldapUsername: 'student',
      role: UserRole.USER,
    });
  });

  it('scopes a single journal lookup to the visible roles', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ADMIN });
    gameRepository.findOneOrFail.mockResolvedValue({
      id: 'game-1',
      name: 'Aventura',
      points: 10,
      journal: { '1': {}, '2': {} },
      completedChapters: [{}, {}, {}],
      unlockedStory2At: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      user: {
        id: 'user-1',
        ldapUsername: 'student',
        givenName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        program: 'Diseño',
        semester: 3,
        role: UserRole.USER,
      },
    });

    const detail = await service.findJournalForActor('game-1', 'actor-id');

    expect(gameRepository.findOneOrFail).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'game-1', user: { role: In([UserRole.USER]) } },
      }),
    );
    expect(detail.entryCount).toBe(2);
    expect(detail.completedChapterCount).toBe(3);
    expect(detail.owner.ldapUsername).toBe('student');
  });
});
