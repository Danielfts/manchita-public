/**
 * Every screen the app reports time against.
 *
 * Mirrors `backend/src/activity/app-view.ts` — the ids travel over the wire and
 * are stored verbatim, so the two lists have to agree. Ids are append-only:
 * renaming one orphans the rows already recorded under the old id.
 */
export enum AppView {
  ASSISTANT_MENU = 'ASSISTANT_MENU',

  QNA_CHAT = 'QNA_CHAT',

  GUIDE_NEW_GAME = 'GUIDE_NEW_GAME',
  GUIDE_CHAPTER = 'GUIDE_CHAPTER',

  EXPLORE_NEW_GAME = 'EXPLORE_NEW_GAME',
  EXPLORE_CHAPTER = 'EXPLORE_CHAPTER',

  JOURNAL_LIST = 'JOURNAL_LIST',
  JOURNAL_DETAIL = 'JOURNAL_DETAIL',

  USER_ADMIN = 'USER_ADMIN',
  ADMIN_JOURNAL_LIST = 'ADMIN_JOURNAL_LIST',
  ADMIN_JOURNAL_DETAIL = 'ADMIN_JOURNAL_DETAIL',
  ADMIN_CONVERSATION_LIST = 'ADMIN_CONVERSATION_LIST',
  ADMIN_QNA_CONVERSATION = 'ADMIN_QNA_CONVERSATION',
  ADMIN_GAME_CONVERSATION = 'ADMIN_GAME_CONVERSATION',

  PROFILE = 'PROFILE',
  ACTIVITY_LOG = 'ACTIVITY_LOG',
  CREDITS = 'CREDITS',

  UNKNOWN = 'UNKNOWN',
}

/** Coarse grouping of views, which is what the activity page leads with. */
export enum AppArea {
  QNA = 'QNA',
  GUIDE = 'GUIDE',
  EXPLORE = 'EXPLORE',
  JOURNAL = 'JOURNAL',
  SUPERVISION = 'SUPERVISION',
  ACCOUNT = 'ACCOUNT',
  OTHER = 'OTHER',
}

/**
 * Route patterns, matched against the URL's path segments in order — the first
 * match wins, so a literal pattern has to come before the wildcard that would
 * also swallow it.
 *
 * `*` matches exactly one segment, `**` matches the rest (including none).
 * `/login` is deliberately absent: it is reached without a token, so a ping
 * from it would be rejected anyway.
 */
const ROUTE_VIEWS: ReadonlyArray<readonly [readonly string[], AppView]> = [
  [['menu'], AppView.ASSISTANT_MENU],
  [['credits'], AppView.CREDITS],
  [['profile'], AppView.PROFILE],
  [['activity'], AppView.ACTIVITY_LOG],

  [['home', '**'], AppView.QNA_CHAT],

  [['journal'], AppView.JOURNAL_LIST],
  [['journal', '*'], AppView.JOURNAL_DETAIL],

  [['user-admin', 'journals'], AppView.ADMIN_JOURNAL_LIST],
  [['user-admin', 'journals', '*'], AppView.ADMIN_JOURNAL_DETAIL],
  [['user-admin', 'conversations'], AppView.ADMIN_CONVERSATION_LIST],
  [['user-admin', 'conversations', 'chats', '*'], AppView.ADMIN_QNA_CONVERSATION],
  [['user-admin', 'conversations', 'games', '*'], AppView.ADMIN_GAME_CONVERSATION],
  [['user-admin'], AppView.USER_ADMIN],

  // Story 1 is Manchita Guía, story 2 is Manchita Explora. `new` and the bare
  // route are both the setup screen; anything deeper is a chapter being played.
  [['story', '1', 'game'], AppView.GUIDE_NEW_GAME],
  [['story', '1', 'game', 'new'], AppView.GUIDE_NEW_GAME],
  [['story', '1', 'game', '**'], AppView.GUIDE_CHAPTER],
  [['story', '2', 'game'], AppView.EXPLORE_NEW_GAME],
  [['story', '2', 'game', 'new'], AppView.EXPLORE_NEW_GAME],
  [['story', '2', 'game', '**'], AppView.EXPLORE_CHAPTER],
];

function matches(pattern: readonly string[], segments: string[]): boolean {
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === '**') return true; // matches the rest, including none
    if (i >= segments.length) return false;
    if (pattern[i] !== '*' && pattern[i] !== segments[i]) return false;
  }
  return pattern.length === segments.length;
}

/**
 * The view a URL belongs to, or null when the route is not tracked. Query
 * string and fragment are ignored; matrix parameters (`;key=value`) are
 * stripped so a segment still matches its literal.
 */
export function resolveView(url: string): AppView | null {
  const path = url.split('#')[0].split('?')[0];
  const segments = path
    .split('/')
    .map((segment) => segment.split(';')[0])
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) return null;

  for (const [pattern, view] of ROUTE_VIEWS) {
    if (matches(pattern, segments)) return view;
  }
  return null;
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

/** Human labels for the activity page, in the app's language. */
export const VIEW_LABELS: Record<AppView, string> = {
  [AppView.ASSISTANT_MENU]: 'Menú de asistentes',

  [AppView.QNA_CHAT]: 'Conversación con Manchita Q&A',

  [AppView.GUIDE_NEW_GAME]: 'Nueva partida de Guía',
  [AppView.GUIDE_CHAPTER]: 'Capítulos de Guía',

  [AppView.EXPLORE_NEW_GAME]: 'Nueva partida de Explora',
  [AppView.EXPLORE_CHAPTER]: 'Capítulos de Explora',

  [AppView.JOURNAL_LIST]: 'Mis bitácoras',
  [AppView.JOURNAL_DETAIL]: 'Detalle de bitácora',

  [AppView.USER_ADMIN]: 'Administración de usuarios',
  [AppView.ADMIN_JOURNAL_LIST]: 'Bitácoras de otros usuarios',
  [AppView.ADMIN_JOURNAL_DETAIL]: 'Detalle de bitácora de otro usuario',
  [AppView.ADMIN_CONVERSATION_LIST]: 'Conversaciones de otros usuarios',
  [AppView.ADMIN_QNA_CONVERSATION]: 'Conversación Q&A de otro usuario',
  [AppView.ADMIN_GAME_CONVERSATION]: 'Conversación de partida de otro usuario',

  [AppView.PROFILE]: 'Perfil',
  [AppView.ACTIVITY_LOG]: 'Actividad',
  [AppView.CREDITS]: 'Créditos',

  [AppView.UNKNOWN]: 'Sin identificar',
};

export const AREA_LABELS: Record<AppArea, string> = {
  [AppArea.QNA]: 'Manchita Q&A',
  [AppArea.GUIDE]: 'Manchita Guía',
  [AppArea.EXPLORE]: 'Manchita Explora',
  [AppArea.JOURNAL]: 'Bitácoras',
  [AppArea.SUPERVISION]: 'Supervisión',
  [AppArea.ACCOUNT]: 'Cuenta',
  [AppArea.OTHER]: 'Otros',
};

/** Icon and accent colour per area, shared by the summary cards. */
export const AREA_STYLES: Record<AppArea, { icon: string; color: string }> = {
  [AppArea.QNA]: { icon: 'bi-chat-dots-fill', color: '#469fea' },
  [AppArea.GUIDE]: { icon: 'bi-book-fill', color: '#ff6a00' },
  [AppArea.EXPLORE]: { icon: 'bi-compass-fill', color: '#345ba6' },
  [AppArea.JOURNAL]: { icon: 'bi-journal-richtext', color: '#2e9e75' },
  [AppArea.SUPERVISION]: { icon: 'bi-people-fill', color: '#8e5bd0' },
  [AppArea.ACCOUNT]: { icon: 'bi-person-gear', color: '#6c757d' },
  [AppArea.OTHER]: { icon: 'bi-three-dots', color: '#adb5bd' },
};

/** Display order for the area cards, most product-relevant first. */
export const AREA_ORDER: readonly AppArea[] = [
  AppArea.QNA,
  AppArea.GUIDE,
  AppArea.EXPLORE,
  AppArea.JOURNAL,
  AppArea.SUPERVISION,
  AppArea.ACCOUNT,
  AppArea.OTHER,
];
