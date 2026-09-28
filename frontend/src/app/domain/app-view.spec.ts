import { AppView, VIEW_AREAS, VIEW_LABELS, resolveView } from './app-view';

describe('resolveView', () => {
  it('maps every tracked route to its view', () => {
    const cases: [string, AppView][] = [
      ['/menu', AppView.ASSISTANT_MENU],
      ['/credits', AppView.CREDITS],
      ['/profile', AppView.PROFILE],
      ['/activity', AppView.ACTIVITY_LOG],
      ['/home', AppView.QNA_CHAT],
      ['/home/chat/9f1c', AppView.QNA_CHAT],
      ['/journal', AppView.JOURNAL_LIST],
      ['/journal/9f1c', AppView.JOURNAL_DETAIL],
      ['/user-admin', AppView.USER_ADMIN],
      ['/user-admin/journals', AppView.ADMIN_JOURNAL_LIST],
      ['/user-admin/journals/9f1c', AppView.ADMIN_JOURNAL_DETAIL],
      ['/user-admin/conversations', AppView.ADMIN_CONVERSATION_LIST],
      ['/user-admin/conversations/chats/9f1c', AppView.ADMIN_QNA_CONVERSATION],
      ['/user-admin/conversations/games/9f1c', AppView.ADMIN_GAME_CONVERSATION],
      ['/story/1/game', AppView.GUIDE_NEW_GAME],
      ['/story/1/game/new', AppView.GUIDE_NEW_GAME],
      ['/story/1/game/9f1c', AppView.GUIDE_CHAPTER],
      ['/story/1/game/9f1c/chapter/3/chat/7a2b', AppView.GUIDE_CHAPTER],
      ['/story/2/game', AppView.EXPLORE_NEW_GAME],
      ['/story/2/game/new', AppView.EXPLORE_NEW_GAME],
      ['/story/2/game/9f1c', AppView.EXPLORE_CHAPTER],
      ['/story/2/game/9f1c/chapter/13/chat/7a2b', AppView.EXPLORE_CHAPTER],
    ];

    for (const [url, expected] of cases) {
      expect(resolveView(url)).toBe(expected);
    }
  });

  it('ignores the query string and fragment', () => {
    expect(resolveView('/journal/9f1c?tab=2#top')).toBe(AppView.JOURNAL_DETAIL);
  });

  it('does not track login, the root path or an unknown route', () => {
    expect(resolveView('/login')).toBeNull();
    expect(resolveView('/')).toBeNull();
    expect(resolveView('/somewhere-else')).toBeNull();
    // A deeper URL under a leaf route is not silently attributed to it.
    expect(resolveView('/profile/settings')).toBeNull();
  });

  it('gives every view an area and a label', () => {
    for (const view of Object.values(AppView)) {
      expect(VIEW_AREAS[view]).toBeDefined();
      expect(VIEW_LABELS[view]).toBeTruthy();
    }
  });
});
