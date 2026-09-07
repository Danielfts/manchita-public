import { UserRole } from 'src/user/entities/user.entity';

/** One row of the cross-user journal browser: a game plus its owner. */
export interface JournalSummaryDto {
  gameId: string;
  gameName: string | null;
  points: number;
  /** Number of chapter entries stored in the game's `journal` JSONB column. */
  entryCount: number;
  completedChapterCount: number;
  unlockedStory2At: Date | null;
  /** The journal's creation / last-write time — the game row's timestamps. */
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  ldapUsername: string;
  givenName: string;
  lastName: string;
  email: string;
  program: string;
  semester: number;
  role: UserRole;
}

/** A single user's journal, as served to an admin viewing someone else's. */
export interface JournalDetailDto {
  gameId: string;
  gameName: string | null;
  points: number;
  entryCount: number;
  completedChapterCount: number;
  unlockedStory2At: Date | null;
  createdAt: Date;
  updatedAt: Date;
  journal: Record<string, unknown>;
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
