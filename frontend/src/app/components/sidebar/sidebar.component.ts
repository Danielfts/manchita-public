import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { ChatSessionDTO } from '../../domain';
import { ChatService } from '../../services';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { NgbDropdownModule, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AppToastService } from '../../services/app-toast.service';
import { GameService } from '../../services/game.service';
import { RenameModalComponent } from '../rename-modal/rename-modal.component';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, TitleCasePipe, RouterLinkActive, NgbDropdownModule],
  providers: [DatePipe],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit {
  // injections
  private readonly chatService = inject(ChatService);
  private readonly gameService = inject(GameService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(AppToastService);
  private readonly modalService = inject(NgbModal);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly datePipe = inject(DatePipe);
  // inputs
  chatSummaries = this.chatService.chatSummaries;
  gameSummaries = toSignal(this.gameService.getGames(), { initialValue: [] });
  filteredGameSummaries = computed(() => {
    // For both Story 1 and Story 2, show all games
    // In Story 2, games without unlockedStory2At will be disabled in the template
    return this.gameSummaries();
  });
  // state
  mode = signal<'chat' | 'game' | 'pro' | null>(null);
  newButtonLabel = computed(() => {
    const mode = this.mode();
    switch (mode) {
      case 'chat':
        return 'Nuevo Chat';
      case 'game':
        return 'Nuevo Juego';
      case 'pro':
        return 'Nuevo Juego';
      default:
        return '?';
    }
  });
  navData = computed(() => {
    const mode = this.mode();
    switch (mode) {
      case 'chat':
        return this.chatSummaries;
      case 'game':
        return this.filteredGameSummaries;
      case 'pro':
        return this.filteredGameSummaries;
      default:
        return this.chatSummaries;
    }
  });
  profile = this.authService.profile;
  userName = computed(() => {
    const profileValue = this.profile();
    return `${profileValue?.givenName} ${profileValue?.lastName}`;
  });
  role = computed(() => {
    const profileValue = this.profile();
    return profileValue?.role;
  });
  userIgn: string = 'IGN 1';
  userPoints = computed(() => 0);
  userProfilePictureUrl: string | null = null;

  getChatHistory() {
    this.chatService.getChatHistory().then((response) => {
      this.chatService.setChatSummaries(response.data);
    });
  }

  getCreateAction() {
    switch (this.mode()) {
      case 'chat':
        return this.createNewChat;
      case 'game':
        return this.createNewGame;
      case 'pro':
        return this.createNewGame;
      default:
        return () => {};
    }
  }

  createNewGame = async () => {
    const paramMap = this.route.snapshot.paramMap;
    console.debug('Create new game param map');
    console.debug(paramMap);
    const storyId = parseInt(paramMap.get('storyId') ?? '1');
    const { data } = await this.gameService.createGame(undefined);
    this.toastService.show('Juego creado exitosamente', '');
    this.router.navigate(['story', storyId, 'game', data.id]);
  };

  createNewChat = () => {
    this.chatService.createChat().then((response) => {
      const data = response.data;
      console.debug('Chat Created successfully');
      this.toastService.show('Chat creado exitosamente', '');
      this.chatService.addChatSummaryToStart(response.data);
      this.router.navigate(['home', 'chat', data.id]);
    });
  };

  get deleteAction() {
    switch (this.mode()) {
      case 'chat':
        return this.deleteChat;
      case 'game':
        return this.deleteGame;
      case 'pro':
        return this.deleteGame;
      default:
        return () => {};
    }
  }

  get renameAction() {
    switch (this.mode()) {
      case 'chat':
        return this.renameChat;
      case 'game':
        return this.renameGame;
      case 'pro':
        return this.renameGame;
      default:
        return () => {};
    }
  }

  deleteChat = (chatId: string) => {
    this.chatService.deleteChat(chatId).then((response) => {
      console.debug('Chat deleted successfully');
      this.toastService.show('Chat eliminado exitosamente', '');
      this.chatService.removeChatSummary(chatId);
      console.debug(this.route.snapshot.firstChild?.paramMap);
      const activatedChatId =
        this.route.snapshot.firstChild?.paramMap.get('chatId');
      if (activatedChatId === chatId) {
        this.router.navigate(['home', 'chat', 'new']);
      }
    });
  };

  deleteGame = async (gameId: string) => {
    await this.gameService.deleteGame(gameId);
    this.toastService.show('Juego eliminado exitosamente', '');
    const childRouteParams = this.route.snapshot.firstChild?.paramMap;
    const currentRouteParams = this.route.snapshot.paramMap;
    console.debug(`Child route params:`);
    console.debug(childRouteParams);
    console.debug(`Current route params:`);
    console.debug(currentRouteParams);
    const activatedGameId = childRouteParams?.get('gameId');
    const activatedStoryId = currentRouteParams.get('storyId');
    if (gameId === activatedGameId) {
      this.router.navigate(['/', 'story', activatedStoryId, 'game', 'new']);
    }
  };

  renameChat = (id: string, existingName: string = '') => {
    const modal = this.modalService.open(RenameModalComponent, {
      centered: true,
    });
    modal.componentInstance.setName(existingName);
    modal.result
      .then((value: string) => {
        this.chatService.renameChat(id, value);
      })
      .catch(() => {});
  };

  renameGame = (id: string, existingName: string = '') => {
    const modal = this.modalService.open(RenameModalComponent, {
      centered: true,
    });
    modal.componentInstance.setName(existingName);
    modal.result
      .then((value: string) => {
        this.gameService.renameGame(id, value);
      })
      .catch(() => {});
  };

  completeGame = (gameId: string) => {
    this.gameService.completeAllChapters(gameId);
  };

  goToJournal = (gameId: string) => {
    const storyId = this.route.snapshot.paramMap.get('storyId') ?? '1';
    this.router.navigate(['/journal', gameId], { queryParams: { storyId } });
  };

  getFormattedChatName(chatDto: ChatSessionDTO) {
    const { createdAt, name } = chatDto;
    const formattedDate =
      this.datePipe.transform(createdAt, 'MMM d', 'es-ES') || '';
    if (name) return name;
    let prefix = '';
    switch (this.mode()) {
      case 'chat':
        prefix = 'Nuevo Chat';
        break;
      case 'pro':
        prefix = 'Juego';
        break;
      case 'game':
        prefix = 'Juego';
        break;
      default:
        break;
    }
    return `${prefix} - ${formattedDate}`;
  }

  getNavigationRoute(id: string) {
    if (this.mode() === 'chat') {
      return ['/', 'home', 'chat', id];
    } else if (this.mode() === 'game') {
      return ['/', 'story', 1, 'game', id];
    } else {
      return ['/', 'story', 2, 'game', id];
    }
  }

  isGameDisabledForStory2(game: ChatSessionDTO): boolean {
    const mode = this.mode();
    // In Story 2 mode ('pro'), disable games that don't have Story 2 unlocked
    if (mode === 'pro' && 'unlockedStory2At' in game) {
      return (game as any).unlockedStory2At === null;
    }
    return false;
  }

  logout = () => this.authService.logout();

  // Component lifecycle methods
  constructor() {}

  ngOnInit(): void {
    this.getChatHistory();
    const snapshot = this.route.snapshot;
    const storyId = snapshot.paramMap.get('storyId');
    const url = snapshot.url;
    const root = url[0].path;
    switch (root) {
      case 'home':
        this.mode.set('chat');
        break;
      case 'story':
        if (storyId === '1') {
          this.mode.set('game');
        } else if (storyId === '2') {
          this.mode.set('pro');
        } else console.error('Unexpeted route configuration');
        break;
      default:
        console.error('Unexpeted route configuration');
        break;
    }
  }
}
