import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from 'src/shared';

/**
 * Allow-list of columns the cross-user journal browser may be sorted by.
 *
 * Same defence as `USER_SORTABLE_FIELDS`: the value that reaches the query
 * builder is provably one of these literals, so it can be mapped to a raw SQL
 * expression without opening an injection hole. `createdAt`/`updatedAt` are the
 * *game's* timestamps, which is what a journal's creation/last-write time is —
 * the journal is a JSONB column on `game`, and merging a chapter entry into it
 * bumps `updated_at`.
 */
export const JOURNAL_SORTABLE_FIELDS = [
  'ldapUsername',
  'givenName',
  'lastName',
  'email',
  'program',
  'semester',
  'role',
  'gameName',
  'points',
  'entryCount',
  'completedChapterCount',
  'createdAt',
  'updatedAt',
] as const;

export type JournalSortField = (typeof JOURNAL_SORTABLE_FIELDS)[number];

/**
 * Maps a sortable field onto the SQL it orders by. `entryCount` and
 * `completedChapterCount` are computed columns, ordered by their output alias.
 */
export const JOURNAL_SORT_EXPRESSIONS: Record<JournalSortField, string> = {
  ldapUsername: 'owner.ldap_username',
  givenName: 'owner.given_name',
  lastName: 'owner.last_name',
  email: 'owner.email',
  program: 'owner.program',
  semester: 'owner.semester',
  role: 'owner.role',
  gameName: 'game.name',
  points: 'game.points',
  entryCount: 'entry_count',
  completedChapterCount: 'completed_chapter_count',
  createdAt: 'game.created_at',
  updatedAt: 'game.updated_at',
};

export class FindJournalsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(JOURNAL_SORTABLE_FIELDS as readonly string[], {
    message: `sortBy must be one of: ${JOURNAL_SORTABLE_FIELDS.join(', ')}`,
  })
  sortBy: JournalSortField = 'updatedAt';

  /**
   * When true, games whose journal has no chapter entries are excluded — the
   * "hide students who have not written anything yet" filter.
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return value;
  })
  @IsBoolean()
  onlyWithEntries: boolean = false;

  /** Narrows the listing to a single owner, for the "journals of X" link. */
  @IsOptional()
  @IsUUID()
  userId?: string;
}
