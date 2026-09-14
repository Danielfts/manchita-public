import { User, UserRole } from '../entities/user.entity';

/**
 * Identifying fields of the account that owns a piece of supervised content (a
 * journal or an AI conversation), as shown to the ROOT/ADMIN reading it.
 */
export interface ContentOwnerDto {
  id: string;
  ldapUsername: string;
  givenName: string;
  lastName: string;
  email: string;
  program: string;
  semester: number;
  role: UserRole;
}

export function toContentOwner(user: User): ContentOwnerDto {
  return {
    id: user.id,
    ldapUsername: user.ldapUsername,
    givenName: user.givenName,
    lastName: user.lastName,
    email: user.email,
    program: user.program,
    semester: user.semester,
    role: user.role,
  };
}

/**
 * Raw-query columns for an owner joined under the `owner` alias. Pairs with
 * `contentOwnerFromRaw`.
 */
export const CONTENT_OWNER_RAW_SELECT = [
  'owner.id AS owner_id',
  'owner.ldap_username AS owner_ldap_username',
  'owner.given_name AS owner_given_name',
  'owner.last_name AS owner_last_name',
  'owner.email AS owner_email',
  'owner.program AS owner_program',
  'owner.semester AS owner_semester',
  'owner.role AS owner_role',
];

export function contentOwnerFromRaw(
  row: Record<string, unknown>,
): ContentOwnerDto {
  return {
    id: row.owner_id as string,
    ldapUsername: row.owner_ldap_username as string,
    givenName: row.owner_given_name as string,
    lastName: row.owner_last_name as string,
    email: row.owner_email as string,
    program: row.owner_program as string,
    semester: Number(row.owner_semester),
    role: row.owner_role as UserRole,
  };
}
