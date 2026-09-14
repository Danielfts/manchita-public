import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';

/** The acting account, as read from the database for a supervision check. */
export type Supervisor = Pick<
  User,
  'id' | 'role' | 'givenName' | 'lastName' | 'ldapUsername'
>;

/**
 * The single home of the rule that decides whose content — journals, AI
 * conversations and their downloadable reports — an account may read.
 *
 * The rule is strictly-lower rank: ROOT sees ADMIN and USER, ADMIN sees only
 * USER, and nobody sees their own rank (an admin reading another admin's
 * content is peer surveillance, not supervision — root can do it instead).
 */
@Injectable()
export class SupervisionService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /** Roles whose content `actorRole` is allowed to read. */
  static supervisedRoles(actorRole: UserRole): UserRole[] {
    switch (actorRole) {
      case UserRole.ROOT:
        return [UserRole.ADMIN, UserRole.USER];
      case UserRole.ADMIN:
        return [UserRole.USER];
      default:
        return [];
    }
  }

  /**
   * Resolves the acting user and the roles they supervise.
   *
   * Read from the database rather than the JWT on purpose: the token carries a
   * snapshot of the role that stays stale until it expires, so a demoted admin
   * would keep reading student content for the life of their token.
   *
   * @param actorId - The ID of the user performing the request
   * @throws ForbiddenException - If the actor may not read anyone's content
   */
  async resolveSupervisor(
    actorId: string,
  ): Promise<{ supervisor: Supervisor; roles: UserRole[] }> {
    const actor = await this.userRepository.findOne({
      where: { id: actorId },
      select: {
        id: true,
        role: true,
        givenName: true,
        lastName: true,
        ldapUsername: true,
      },
    });
    const roles = actor ? SupervisionService.supervisedRoles(actor.role) : [];
    if (!actor || roles.length === 0) {
      throw new ForbiddenException(
        'You are not allowed to read other users’ content',
      );
    }
    return { supervisor: actor, roles };
  }

  /** Shorthand for callers that only need the visible roles. */
  async resolveSupervisedRoles(actorId: string): Promise<UserRole[]> {
    return (await this.resolveSupervisor(actorId)).roles;
  }
}
