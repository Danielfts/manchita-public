/**
 * Every screen the app reports time against, and how those screens group.
 *
 * View ids are stored verbatim in `mode_activity_session.app_view`, so they are
 * append-only: renaming one orphans the rows already recorded under the old id.
 * Add a view here, map it in `VIEW_AREAS`, and teach the frontend resolver
 * (`frontend/src/app/domain/app-view.ts`) which route produces it — a route the
 * resolver does not recognise is simply not tracked.
 */
export enum AppView {
  /** Assistant picker, the landing screen after login. */
  ASSISTANT_MENU = 'ASSISTANT_MENU',

  /** Manchita Q&A, with or without an open conversation. */
  QNA_CHAT = 'QNA_CHAT',

  /** Manchita Guía (story 1): starting a run, and playing a chapter. */
  GUIDE_NEW_GAME = 'GUIDE_NEW_GAME',
  GUIDE_CHAPTER = 'GUIDE_CHAPTER',

  /** Manchita Explora (story 2): starting a run, and playing a chapter. */
  EXPLORE_NEW_GAME = 'EXPLORE_NEW_GAME',
  EXPLORE_CHAPTER = 'EXPLORE_CHAPTER',

  /** The student reading their own journal. */
  JOURNAL_LIST = 'JOURNAL_LIST',
  JOURNAL_DETAIL = 'JOURNAL_DETAIL',

  /** ROOT/ADMIN screens: account management and cross-user browsing. */
  USER_ADMIN = 'USER_ADMIN',
  ADMIN_JOURNAL_LIST = 'ADMIN_JOURNAL_LIST',
  ADMIN_JOURNAL_DETAIL = 'ADMIN_JOURNAL_DETAIL',
  ADMIN_CONVERSATION_LIST = 'ADMIN_CONVERSATION_LIST',
  ADMIN_QNA_CONVERSATION = 'ADMIN_QNA_CONVERSATION',
  ADMIN_GAME_CONVERSATION = 'ADMIN_GAME_CONVERSATION',

  /** Account-level screens that belong to no assistant. */
  PROFILE = 'PROFILE',
  ACTIVITY_LOG = 'ACTIVITY_LOG',
  CREDITS = 'CREDITS',

  /**
   * Fallback for rows whose view could not be established. Nothing writes it:
   * it exists as the column default so the legacy backfill has a safe landing
   * value (see `backend/sql/activity-views.sql`).
   */
  UNKNOWN = 'UNKNOWN',
}

/** Coarse grouping of views, which is what the activity page summarises. */
export enum AppArea {
  QNA = 'QNA',
  GUIDE = 'GUIDE',
  EXPLORE = 'EXPLORE',
  JOURNAL = 'JOURNAL',
  SUPERVISION = 'SUPERVISION',
  ACCOUNT = 'ACCOUNT',
  OTHER = 'OTHER',
}

export const VIEW_AREAS: Record<AppView, AppArea> = {
  [AppView.ASSISTANT_MENU]: AppArea.ACCOUNT,

  [AppView.QNA_CHAT]: AppArea.QNA,

  [AppView.GUIDE_NEW_GAME]: AppArea.GUIDE,
  [AppView.GUIDE_CHAPTER]: AppArea.GUIDE,

  [AppView.EXPLORE_NEW_GAME]: AppArea.EXPLORE,
  [AppView.EXPLORE_CHAPTER]: AppArea.EXPLORE,

  [AppView.JOURNAL_LIST]: AppArea.JOURNAL,
  [AppView.JOURNAL_DETAIL]: AppArea.JOURNAL,

  [AppView.USER_ADMIN]: AppArea.SUPERVISION,
  [AppView.ADMIN_JOURNAL_LIST]: AppArea.SUPERVISION,
  [AppView.ADMIN_JOURNAL_DETAIL]: AppArea.SUPERVISION,
  [AppView.ADMIN_CONVERSATION_LIST]: AppArea.SUPERVISION,
  [AppView.ADMIN_QNA_CONVERSATION]: AppArea.SUPERVISION,
  [AppView.ADMIN_GAME_CONVERSATION]: AppArea.SUPERVISION,

  [AppView.PROFILE]: AppArea.ACCOUNT,
  [AppView.ACTIVITY_LOG]: AppArea.ACCOUNT,
  [AppView.CREDITS]: AppArea.ACCOUNT,

  [AppView.UNKNOWN]: AppArea.OTHER,
};

export const ALL_VIEWS = Object.values(AppView);
export const ALL_AREAS = Object.values(AppArea);

/** The area a view belongs to, falling back to `OTHER` for unknown ids. */
export function areaOfView(view: string): AppArea {
  return VIEW_AREAS[view as AppView] ?? AppArea.OTHER;
}
