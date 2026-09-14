import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User, UserRole } from './entities/user.entity';
import { SupervisionService } from './supervision.service';

describe('SupervisionService', () => {
  let service: SupervisionService;
  let userRepository: { findOne: jest.Mock };

  beforeEach(async () => {
    userRepository = { findOne: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        SupervisionService,
        { provide: getRepositoryToken(User), useValue: userRepository },
      ],
    }).compile();
    service = module.get(SupervisionService);
  });

  it('lets ROOT supervise ADMIN and USER', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ROOT });
    await expect(service.resolveSupervisedRoles('actor')).resolves.toEqual([
      UserRole.ADMIN,
      UserRole.USER,
    ]);
  });

  it('lets ADMIN supervise only USER', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.ADMIN });
    await expect(service.resolveSupervisedRoles('actor')).resolves.toEqual([
      UserRole.USER,
    ]);
  });

  it('refuses a plain USER', async () => {
    userRepository.findOne.mockResolvedValue({ role: UserRole.USER });
    await expect(service.resolveSupervisor('actor')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses an actor that no longer exists', async () => {
    userRepository.findOne.mockResolvedValue(null);
    await expect(service.resolveSupervisor('gone')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
