import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User, UserRole } from './entities/user.entity';
import { EntityNotFoundError, In, Repository } from 'typeorm';
import { Medal } from 'src/medal/entities/medal.entity';
import {
  AqcuiredMedalDto,
  BestMedalDto,
  ProfileDto,
  RankingEntryDto,
} from './dto/profile.dto';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  buildPaginatedResult,
  mapWithConcurrency,
  PaginatedResult,
  PASSWORD_SALT_ROUNDS,
} from 'src/shared';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import { RotateUserPasswordsDto } from './dto/rotate-user-passwords.dto';
import { PublicUser, USER_PUBLIC_SELECT } from './user.constants';

type CsvImportFailure = {
  row: number;
  ldapUsername?: string;
  reason: string;
};

type CsvImportResult = {
  totalRows: number;
  createdCount: number;
  failedCount: number;
  failures: CsvImportFailure[];
};

type RotatePasswordsResult = {
  requested: number;
  rotated: number;
  /**
   * Identifying fields of the rotated accounts, so the caller can build a
   * credential handout by joining against the passwords it generated.
   * The passwords themselves are deliberately never echoed back.
   */
  users: Array<
    Pick<User, 'id' | 'ldapUsername' | 'givenName' | 'lastName' | 'email'>
  >;
};

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UsersMedals)
    private readonly usersMedalsRepository: Repository<UsersMedals>,
  ) {}

  /**
   * Creates a new user in the database.
   * Hashes the password using bcrypt and sets the default role to USER if not provided.
   * @param createUserDto - The data transfer object containing user information
   * @returns Promise<User> - The created user entity without the password
   */
  async create(createUserDto: CreateUserDto): Promise<Omit<User, 'password'>> {
    // Hash the password
    const hashedPassword = await bcrypt.hash(
      createUserDto.password,
      PASSWORD_SALT_ROUNDS,
    );

    // Create user entity with hashed password and default role
    const user = this.userRepository.create({
      ...createUserDto,
      password: hashedPassword,
      role: createUserDto.role || UserRole.USER,
    });

    // Save user to database
    const savedUser = await this.userRepository.save(user);

    // Return user without password for security
    const { password, ...userWithoutPassword } = savedUser;
    return userWithoutPassword;
  }

  async importFromCsv(csvContent: string): Promise<CsvImportResult> {
    const rows = this.parseCsvRows(csvContent);

    if (rows.length === 0) {
      throw new BadRequestException('CSV file is empty');
    }

    const header = rows[0].map((value) => value.trim());
    const expectedHeader = [
      'ldapUsername',
      'role',
      'givenName',
      'lastName',
      'email',
      'program',
      'semester',
      'password',
      'imageUrl',
    ];

    const invalidHeader =
      header.length !== expectedHeader.length ||
      expectedHeader.some((column, index) => header[index] !== column);

    if (invalidHeader) {
      throw new BadRequestException(
        `Invalid CSV header. Expected: ${expectedHeader.join(',')}`,
      );
    }

    const dataRows = rows.slice(1).filter((row) => row.some((cell) => !!cell));
    const failures: CsvImportFailure[] = [];
    let createdCount = 0;

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      const rowNumber = i + 2;

      if (row.length !== expectedHeader.length) {
        failures.push({
          row: rowNumber,
          reason: `Expected ${expectedHeader.length} columns, got ${row.length}`,
        });
        continue;
      }

      const [
        ldapUsername,
        role,
        givenName,
        lastName,
        email,
        program,
        semester,
        password,
        imageUrl,
      ] = row;

      const dtoInput: Partial<CreateUserDto> = {
        ldapUsername: ldapUsername?.trim(),
        role: (role?.trim() || undefined) as UserRole | undefined,
        givenName: givenName?.trim(),
        lastName: lastName?.trim(),
        email: email?.trim(),
        program: program?.trim(),
        semester: Number.parseInt((semester ?? '').trim(), 10),
        password: password?.trim(),
        imageUrl: imageUrl?.trim() ? imageUrl.trim() : null,
      };

      const dto = plainToInstance(CreateUserDto, dtoInput);
      const validationErrors = validateSync(dto);

      if (validationErrors.length > 0) {
        failures.push({
          row: rowNumber,
          ldapUsername: dtoInput.ldapUsername,
          reason: validationErrors
            .flatMap((error) => Object.values(error.constraints ?? {}))
            .join('; '),
        });
        continue;
      }

      const usernameExists = await this.userRepository.existsBy({
        ldapUsername: dto.ldapUsername,
      });
      if (usernameExists) {
        failures.push({
          row: rowNumber,
          ldapUsername: dto.ldapUsername,
          reason: 'ldapUsername already exists',
        });
        continue;
      }

      const emailExists = await this.userRepository.existsBy({
        email: dto.email,
      });
      if (emailExists) {
        failures.push({
          row: rowNumber,
          ldapUsername: dto.ldapUsername,
          reason: 'email already exists',
        });
        continue;
      }

      await this.create(dto);
      createdCount++;
    }

    return {
      totalRows: dataRows.length,
      createdCount,
      failedCount: failures.length,
      failures,
    };
  }

  private parseCsvRows(content: string): string[][] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentValue = '';
    let insideQuotes = false;

    for (let i = 0; i < content.length; i++) {
      const char = content[i];
      const next = content[i + 1];

      if (char === '"') {
        if (insideQuotes && next === '"') {
          currentValue += '"';
          i++;
        } else {
          insideQuotes = !insideQuotes;
        }
        continue;
      }

      if (char === ',' && !insideQuotes) {
        currentRow.push(currentValue.trim());
        currentValue = '';
        continue;
      }

      if ((char === '\n' || char === '\r') && !insideQuotes) {
        if (char === '\r' && next === '\n') {
          i++;
        }

        currentRow.push(currentValue.trim());
        currentValue = '';

        if (currentRow.length > 1 || currentRow[0] !== '') {
          rows.push(currentRow);
        }

        currentRow = [];
        continue;
      }

      currentValue += char;
    }

    if (currentValue.length > 0 || currentRow.length > 0) {
      currentRow.push(currentValue.trim());
      if (currentRow.length > 1 || currentRow[0] !== '') {
        rows.push(currentRow);
      }
    }

    return rows;
  }

  /**
   * Retrieves a paginated, sorted page of users, without their password hashes.
   *
   * Omitting `limit` returns every row (the current frontend loads the whole
   * table and pages client-side); the result then describes itself as a single
   * full page. `id` is applied as a secondary sort so page boundaries stay
   * deterministic when the primary sort column has ties.
   *
   * No relations are loaded here on purpose — adding any would make `take`
   * multiply rows across the join, and this would need a query builder instead.
   *
   * @param query - Pagination and sorting parameters
   * @returns Promise<PaginatedResult<PublicUser>> - One page of users
   */
  async findAll(
    query: FindUsersQueryDto,
  ): Promise<PaginatedResult<PublicUser>> {
    const { page, limit, sortBy, sortOrder } = query;

    const [rows, total] = await this.userRepository.findAndCount({
      select: USER_PUBLIC_SELECT,
      order: { [sortBy]: sortOrder, id: 'ASC' },
      skip: limit ? (page - 1) * limit : undefined,
      take: limit,
    });

    return buildPaginatedResult(rows as PublicUser[], total, page, limit);
  }

  /**
   * Retrieves the global ranking of users sorted by points (mofids) descending.
   * Only selects the necessary columns for an optimized query.
   * @returns Promise<RankingEntryDto[]> - Ordered ranking list with position, full name, program and score
   */
  async findRanking(): Promise<RankingEntryDto[]> {
    const rows = await this.userRepository
      .createQueryBuilder('user')
      .select(['user.givenName', 'user.lastName', 'user.program'])
      .leftJoin('user.games', 'game')
      .addSelect(['game.points'])
      .leftJoin('user.acquiredMedals', 'userMedal')
      .addSelect(['userMedal.medalId'])
      .leftJoin('userMedal.medal', 'medal')
      .addSelect(['medal.id', 'medal.name', 'medal.icon', 'medal.chapterId'])
      .leftJoin('medal.chapter', 'chapter')
      .addSelect(['chapter.story', 'chapter.index'])
      .getMany();

    return rows
      .map((user) => {
        let bestMedal: BestMedalDto | null = null;

        if (user.acquiredMedals?.length) {
          const best = [...user.acquiredMedals].sort((a, b) => {
            const storyDiff = b.medal.chapter.story - a.medal.chapter.story;
            return storyDiff !== 0
              ? storyDiff
              : b.medal.chapter.index - a.medal.chapter.index;
          })[0].medal;

          const { chapter: _chapter, ...medalFields } = best as Medal & {
            chapter: any;
          };
          bestMedal = medalFields as BestMedalDto;
        }

        const totalPoints = (user.games ?? []).reduce(
          (sum, game) => sum + (game.points ?? 0),
          0,
        );

        return {
          position: 0,
          name: `${user.givenName} ${user.lastName}`,
          program: user.program,
          points: totalPoints,
          bestMedal,
        };
      })
      .sort((a, b) => b.points - a.points)
      .map((entry, index) => ({ ...entry, position: index + 1 }));
  }

  /**
   * Retrieves a user's profile by their ID.
   * Includes acquired medals with medal names and the count of AI interactions.
   * Excludes the user's password from the response.
   * @param id - The user ID to retrieve
   * @returns Promise<ProfileDto> - User profile with medals and AI interaction count
   * @throws NotFoundException - If the user is not found
   */
  async findOne(id: string): Promise<ProfileDto> {
    try {
      const userEntity = await this.userRepository.findOneOrFail({
        where: { id },
        relations: {
          acquiredMedals: { medal: true },
          chats: true,
          games: true,
        },
      });
      const { password, chats, acquiredMedals, games, ...userData } = {
        ...userEntity,
      };
      const medalDtos = acquiredMedals.map((item) => {
        const dto: AqcuiredMedalDto = {
          ...item,
          name: item.medal.name,
          icon: item.medal.icon,
        };
        return dto;
      });
      const totalPoints = (games ?? []).reduce(
        (sum, game) => sum + (game.points ?? 0),
        0,
      );
      const dto: ProfileDto = {
        ...userData,
        aiInteractions: chats.length,
        medals: medalDtos,
        points: totalPoints,
      };
      return dto;
    } catch (error) {
      if (error instanceof EntityNotFoundError) throw new NotFoundException();
      throw error;
    }
  }

  /**
   * Checks if a user exists by their ID.
   * @param id - The user ID to check
   * @returns Promise<boolean> - True if user exists, false otherwise
   */
  async checkIfExists(id: string): Promise<boolean> {
    try {
      const _userEntity = await this.userRepository.findOneOrFail({
        where: { id },
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Updates a user's information.
   *
   * Editing yourself is allowed and expected (it is how ROOT/ADMIN maintain
   * their own account); only changing your *own* role is refused, so an admin
   * cannot lock themselves out by self-demoting.
   *
   * @param id - The user ID to update
   * @param updateUserDto - The data transfer object containing updated user information
   * @param actorId - The ID of the user performing the update
   * @returns The updated user
   * @throws ForbiddenException - If the change violates a role protection rule
   */
  async update(
    id: string,
    updateUserDto: UpdateUserDto,
    actorId: string,
  ): Promise<Omit<User, 'password'>> {
    const user = await this.userRepository.findOneByOrFail({ id });
    const roleChanged =
      updateUserDto.role !== undefined && updateUserDto.role !== user.role;

    if (roleChanged && id === actorId) {
      throw new ForbiddenException('You cannot change your own role');
    }
    if (user.role === UserRole.ROOT) {
      await this.assertActorMayManageRoot(actorId);
      if (roleChanged) {
        throw new ForbiddenException('The ROOT role cannot be reassigned');
      }
    }

    Object.assign(user, updateUserDto);
    const saved = await this.userRepository.save(user);
    const { password, ...rest } = saved;
    return rest;
  }

  /**
   * Resets a user's password.
   * @param id - The user ID to update
   * @param resetUserPasswordDto - The payload containing the new plain text password
   * @param actorId - The ID of the user performing the reset
   * @returns The updated user without password
   * @throws ForbiddenException - If a non-ROOT actor targets the ROOT account
   */
  async resetPassword(
    id: string,
    resetUserPasswordDto: ResetUserPasswordDto,
    actorId: string,
  ): Promise<Omit<User, 'password'>> {
    const user = await this.userRepository.findOneByOrFail({ id });

    if (user.role === UserRole.ROOT) {
      await this.assertActorMayManageRoot(actorId);
    }

    user.password = await bcrypt.hash(
      resetUserPasswordDto.password,
      PASSWORD_SALT_ROUNDS,
    );
    const saved = await this.userRepository.save(user);
    const { password, ...rest } = saved;
    return rest;
  }

  /**
   * Rotates the passwords of many users at once.
   *
   * Only accounts with the USER role may be rotated. That is enforced here
   * rather than trusting the caller's selection, and re-asserted in the UPDATE
   * predicate so a role change racing this request cannot slip through.
   *
   * The whole batch is applied in a single transaction: the caller is about to
   * hand out a credential list built from the passwords it sent, so a partial
   * apply would mean silently handing out passwords that do not work.
   *
   * @param dto - The user/password pairs to apply
   * @returns A summary plus the identifying fields of the rotated accounts
   * @throws BadRequestException - If the payload repeats a user
   * @throws NotFoundException - If any user id does not exist
   * @throws ForbiddenException - If any target is not a USER-role account
   */
  async rotatePasswords(
    dto: RotateUserPasswordsDto,
  ): Promise<RotatePasswordsResult> {
    const ids = dto.items.map((item) => item.userId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Duplicate userId entries in payload');
    }

    const targets = await this.userRepository.find({
      where: { id: In(ids) },
      select: {
        id: true,
        role: true,
        ldapUsername: true,
        givenName: true,
        lastName: true,
        email: true,
      },
    });

    if (targets.length !== ids.length) {
      const found = new Set(targets.map((target) => target.id));
      throw new NotFoundException(
        `Unknown user ids: ${ids.filter((id) => !found.has(id)).join(', ')}`,
      );
    }

    const protectedTargets = targets.filter(
      (target) => target.role !== UserRole.USER,
    );
    if (protectedTargets.length > 0) {
      throw new ForbiddenException(
        `Only users with the USER role can be rotated. Rejected: ${protectedTargets
          .map((target) => target.ldapUsername)
          .join(', ')}`,
      );
    }

    // Hashing happens before the transaction opens: bcrypt is deliberately
    // slow, and holding a pooled connection and row locks for the duration
    // would be far more expensive than the writes themselves.
    const hashed = await mapWithConcurrency(dto.items, 4, async (item) => ({
      id: item.userId,
      password: await bcrypt.hash(item.password, PASSWORD_SALT_ROUNDS),
    }));

    await this.userRepository.manager.transaction(async (manager) => {
      for (const entry of hashed) {
        const result = await manager.update(
          User,
          { id: entry.id, role: UserRole.USER },
          { password: entry.password },
        );
        if (result.affected !== 1) {
          throw new ConflictException(
            `User ${entry.id} changed while rotating; no passwords were modified`,
          );
        }
      }
    });

    return {
      requested: dto.items.length,
      rotated: hashed.length,
      users: targets.map(({ role: _role, ...rest }) => rest),
    };
  }

  /**
   * Guards the ROOT account against modification by non-ROOT actors.
   *
   * Without this, an ADMIN could reset the ROOT password and then log in as
   * root — a straightforward privilege escalation. The actor's role is read
   * from the database rather than the JWT, because the token carries a
   * snapshot of the role that stays stale until it expires.
   *
   * @param actorId - The ID of the user performing the operation
   * @throws ForbiddenException - If the actor is not the ROOT user
   */
  private async assertActorMayManageRoot(actorId: string): Promise<void> {
    const actor = await this.userRepository.findOne({
      where: { id: actorId },
      select: { id: true, role: true },
    });
    if (actor?.role !== UserRole.ROOT) {
      throw new ForbiddenException(
        'Only the ROOT user can modify the ROOT account',
      );
    }
  }

  /**
   * Removes a user from the database.
   *
   * Deleting is a hard delete: related chats, games, sessions and medals are
   * removed by the ON DELETE CASCADE constraints on their owning sides.
   *
   * @param id - The user ID to remove
   * @param actorId - The ID of the user performing the deletion
   * @returns Promise<void> - Resolves when the user is successfully removed
   * @throws ForbiddenException - If deleting yourself or the ROOT account
   */
  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new ForbiddenException('You cannot delete your own account');
    }

    const user = await this.userRepository.findOneByOrFail({ id });

    if (user.role === UserRole.ROOT) {
      throw new ForbiddenException('The ROOT user cannot be deleted');
    }

    await this.userRepository.remove(user);
  }

  /**
   * Clears all acquired medals for a user.
   * @param id - The user ID whose medals should be cleared
   * @returns Promise<void> - Resolves when all medals are successfully removed
   * @throws NotFoundException - If the user with the given ID is not found
   */
  async clearAcquiredMedals(id: string): Promise<void> {
    const exists = await this.checkIfExists(id);
    if (!exists) throw new NotFoundException();
    await this.usersMedalsRepository.delete({ userId: id });
  }

  /**
   * Finds a user by their LDAP username.
   * @param username - The LDAP username to search for
   * @returns Promise<User> - The user entity with the matching username
   * @throws NotFoundException - If no user is found with the given username
   */
  async findUserByUsername(username: string): Promise<User> {
    return await this.userRepository
      .findOneByOrFail({
        ldapUsername: username,
      })
      .catch((error) => {
        if (error instanceof EntityNotFoundError)
          throw new NotFoundException('User not found');
        else throw error;
      });
  }
}
