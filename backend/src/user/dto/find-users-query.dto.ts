import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from 'src/shared';

/**
 * Allow-list of columns users may be sorted by.
 *
 * This is the SQL-injection defence for the `order` clause: the value that
 * reaches TypeORM is provably one of these literals. An unknown value is
 * rejected as a 400 instead of reaching the query and surfacing as a 500.
 *
 * `role` is a Postgres enum column, so ordering by it sorts by declaration
 * order (ROOT, ADMIN, USER) rather than alphabetically — which is the more
 * useful ordering here. `id` is excluded because it is reserved as the
 * tie-breaker, and `password` because sorting by a hash is an oracle.
 */
export const USER_SORTABLE_FIELDS = [
  'ldapUsername',
  'role',
  'givenName',
  'lastName',
  'email',
  'program',
  'semester',
  'createdAt',
  'updatedAt',
] as const;

export type UserSortField = (typeof USER_SORTABLE_FIELDS)[number];

export class FindUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(USER_SORTABLE_FIELDS as readonly string[], {
    message: `sortBy must be one of: ${USER_SORTABLE_FIELDS.join(', ')}`,
  })
  sortBy: UserSortField = 'createdAt';
}
