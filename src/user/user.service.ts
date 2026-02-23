import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User, UserRole } from './entities/user.entity';
import { EntityNotFoundError, Repository } from 'typeorm';
import {
  AqcuiredMedalDto,
  ProfileDto,
  RankingEntryDto,
} from './dto/profile.dto';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import * as bcrypt from 'bcrypt';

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
    const hashedPassword = bcrypt.hashSync(createUserDto.password, 10);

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

  /**
   * Retrieves all users from the database.
   * @returns Promise<User[]> - Array of all users without relations
   */
  async findAll(): Promise<User[]> {
    return await this.userRepository.find();
  }

  /**
   * Retrieves the global ranking of users sorted by points (mofids) descending.
   * Only selects the necessary columns for an optimized query.
   * @returns Promise<RankingEntryDto[]> - Ordered ranking list with position, full name, program and score
   */
  async findRanking(): Promise<RankingEntryDto[]> {
    const rows = await this.userRepository
      .createQueryBuilder('user')
      .select([
        'user.givenName',
        'user.lastName',
        'user.program',
        'user.points',
      ])
      .orderBy('user.points', 'DESC')
      .getMany();

    return rows.map((user, index) => ({
      position: index + 1,
      name: `${user.givenName} ${user.lastName}`,
      program: user.program,
      points: user.points,
    }));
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
        relations: { acquiredMedals: { medal: true }, chats: true },
      });
      const { password, chats, acquiredMedals, ...userData } = {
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
      const dto: ProfileDto = {
        ...userData,
        aiInteractions: chats.length,
        medals: medalDtos,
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
  update(id: string, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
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
