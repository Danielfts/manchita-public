import { FindOptionsSelect } from 'typeorm';
import { User } from './entities/user.entity';

/**
 * Columns safe to expose in user listings. `password` is deliberately absent —
 * this is the single source of truth for the public projection, so any query
 * returning users to a client should select through {@link USER_PUBLIC_SELECT}.
 */
export const USER_PUBLIC_FIELDS = [
  'id',
  'ldapUsername',
  'role',
  'givenName',
  'lastName',
  'email',
  'program',
  'semester',
  'imageUrl',
  'createdAt',
  'updatedAt',
] as const;

export type PublicUser = Pick<User, (typeof USER_PUBLIC_FIELDS)[number]>;

export const USER_PUBLIC_SELECT = Object.fromEntries(
  USER_PUBLIC_FIELDS.map((field) => [field, true]),
) as FindOptionsSelect<User>;
