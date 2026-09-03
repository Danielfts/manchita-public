import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User, UserRole } from './entities/user.entity';
import { EntityNotFoundError, Repository } from 'typeorm';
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
  PaginatedResult,
  PASSWORD_SALT_ROUNDS,
} from 'src/shared';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import {
  PublicUser,
  USER_PUBLIC_SELECT,
} from './user.constants';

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
   * @param id - The user ID to update
   * @param updateUserDto - The data transfer object containing updated user information
   * @returns The updated user
   * @todo This method is not yet implemented
   */
  async update(
    id: string,
    updateUserDto: UpdateUserDto,
  ): Promise<Omit<User, 'password'>> {
    try {
      const user = await this.userRepository.findOneByOrFail({ id });
      Object.assign(user, updateUserDto);
      const saved = await this.userRepository.save(user);
      const { password, ...rest } = saved;
      return rest;
    } catch (error) {
      if (error instanceof EntityNotFoundError) throw new NotFoundException();
      throw new InternalServerErrorException();
    }
  }

  /**
   * Resets a user's password.
   * @param id - The user ID to update
   * @param resetUserPasswordDto - The payload containing the new plain text password
   * @returns The updated user without password
   */
  async resetPassword(
    id: string,
    resetUserPasswordDto: ResetUserPasswordDto,
  ): Promise<Omit<User, 'password'>> {
    try {
      const user = await this.userRepository.findOneByOrFail({ id });
      user.password = await bcrypt.hash(
        resetUserPasswordDto.password,
        PASSWORD_SALT_ROUNDS,
      );
      const saved = await this.userRepository.save(user);
      const { password, ...rest } = saved;
      return rest;
    } catch (error) {
      if (error instanceof EntityNotFoundError) throw new NotFoundException();
      throw new InternalServerErrorException();
    }
  }

  /**
   * Removes a user from the database.
   * @param id - The user ID to remove
   * @returns Promise<void> - Resolves when the user is successfully removed
   * @throws NotFoundException - If the user with the given ID is not found
   * @throws InternalServerErrorException - If an error occurs during removal
   */
  async remove(id: string): Promise<void> {
    try {
      const user = await this.userRepository.findOneByOrFail({ id });
      this.userRepository.remove(user);
    } catch (error) {
      if (error instanceof EntityNotFoundError) {
        throw new NotFoundException();
      }
      throw new InternalServerErrorException();
    }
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
