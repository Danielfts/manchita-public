import { Routes } from '@angular/router';
import { LoginComponent } from './views/login/login.component';
import { MainViewComponent } from './views/main-view/main-view.component';
import { SelectAssistantComponent } from './views/select-assistant/select-assistant.component';
import { CreditsComponent } from './components/credits/credits.component';
import { ProfileComponent } from './components/profile/profile.component';
import { authGuard } from './guards/auth.guard';
import { roleGuard } from './guards/role.guard';
import { UserRole } from './domain/user.dto';
import { NewGameComponent } from './components/new-game/new-game.component';
import { gameGuard } from './guards/game.guard';
import { GameComponent } from './components/game/game.component';
import { QnaComponent } from './components/qna/qna.component';
import { UserAdminComponent } from './components/user-admin/user-admin.component';
import { JournalListComponent } from './components/journal-list/journal-list.component';
import { UserJournalsComponent } from './components/user-admin/user-journals/user-journals.component';
import { JournalDetailComponent } from './components/journal-list/journal-detail/journal-detail.component';
import { ActivityLogComponent } from './components/activity-log/activity-log.component';
import { UserConversationsComponent } from './components/user-admin/user-conversations/user-conversations.component';
import { ConversationViewerComponent } from './components/user-admin/conversation-viewer/conversation-viewer.component';

export const routes: Routes = [
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: 'login',
        component: LoginComponent,
      },
      {
        path: 'credits',
        component: CreditsComponent,
      },
      { path: 'menu', component: SelectAssistantComponent },
      {
        path: 'user-admin',
        component: UserAdminComponent,
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      // Cross-user journal browser. Declared after 'user-admin' but matched
      // ahead of it by segment count; the backend re-checks the rank rules.
      {
        path: 'user-admin/journals',
        component: UserJournalsComponent,
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      {
        path: 'user-admin/journals/:gameId',
        component: JournalDetailComponent,
        data: { adminView: true },
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      // Cross-user AI conversation browser, same rules as the journal one.
      {
        path: 'user-admin/conversations',
        component: UserConversationsComponent,
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      {
        path: 'user-admin/conversations/chats/:chatId',
        component: ConversationViewerComponent,
        data: { conversationKind: 'qna' },
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      {
        path: 'user-admin/conversations/games/:gameId',
        component: ConversationViewerComponent,
        data: { conversationKind: 'game' },
        canActivate: [roleGuard([UserRole.ROOT, UserRole.ADMIN])],
      },
      { path: 'profile', component: ProfileComponent },
      { path: 'journal', component: JournalListComponent },
      { path: 'journal/:gameId', component: JournalDetailComponent },
      { path: 'activity', component: ActivityLogComponent },
      {
        path: 'home',
        component: MainViewComponent,
        children: [{ path: 'chat/:chatId', component: QnaComponent }],
      },
      {
        path: 'story/:storyId/game',
        component: MainViewComponent,
        children: [
          {
            path: '',
            component: NewGameComponent,
            pathMatch: 'full',
            canActivate: [gameGuard],
          },
          { path: 'new', component: NewGameComponent, pathMatch: 'full' },
          { path: ':gameId', component: GameComponent, pathMatch: 'full' },
          {
            path: ':gameId/chapter/:chapterId/chat/:chatId',
            component: GameComponent,
            pathMatch: 'full',
          },
        ],
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'login',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
