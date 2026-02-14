import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { EntityNotFoundError, Repository } from 'typeorm';
import { AqcuiredMedalDto, ProfileDto } from './dto/profile.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  create(createUserDto: CreateUserDto) {
    return 'This action adds a new user';
  }

  findAll() {
    return `This action returns all user`;
  }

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
        const dto: AqcuiredMedalDto = { ...item, name: item.medal.name };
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

  update(id: string, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
  }

  remove(id: string) {
    return `This action removes a #${id} user`;
  }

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
