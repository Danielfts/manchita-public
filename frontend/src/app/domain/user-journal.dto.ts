import { JournalEntryValue } from './game-save.dto';
import { UserRole } from './user.dto';

/** Columns the backend allows sorting the cross-user journal list by. */
export type JournalSortField =
  | 'ldapUsername'
  | 'givenName'
  | 'lastName'
  | 'email'
  | 'program'
  | 'semester'
  | 'role'
  | 'gameName'
  | 'points'
  | 'entryCount'
  | 'completedChapterCount'
  | 'createdAt'
  | 'updatedAt';

export interface FindJournalsQuery {
  sortBy?: JournalSortField;
  sortOrder?: 'ASC' | 'DESC';
  page?: number;
  limit?: number;
  /** Hides games whose journal has no chapter entries yet. */
  onlyWithEntries?: boolean;
  userId?: string;
}

/** One row of the journal browser: a game plus the student who owns it. */
export interface UserJournalSummaryDto {
  gameId: string;
  gameName: string | null;
  points: number;
  entryCount: number;
  completedChapterCount: number;
  unlockedStory2At: string | null;
  createdAt: string;
  updatedAt: string;
  userId: string;
  ldapUsername: string;
  givenName: string;
  lastName: string;
  email: string;
  program: string;
  semester: number;
  role: UserRole;
}

export interface UserJournalDetailDto {
  gameId: string;
  gameName: string | null;
  points: number;
  entryCount: number;
  completedChapterCount: number;
  unlockedStory2At: string | null;
  createdAt: string;
  updatedAt: string;
  journal: Record<string, Record<string, JournalEntryValue>>;
  owner: {
    id: string;
    ldapUsername: string;
    givenName: string;
    lastName: string;
    email: string;
    program: string;
    semester: number;
    role: UserRole;
  };
}
