import {
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { ChatSessionDTO } from '../../domain';
import { ChatService } from '../../services';
import { TitleCasePipe } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { AppToastService } from '../../services/app-toast.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, TitleCasePipe, RouterLinkActive, NgbDropdownModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit {
  // injections
  private readonly chatService = inject(ChatService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(AppToastService);
  private readonly router = inject(Router);
  activeChatId = signal<string | null>(null);
  // inputs
  // chatSummaries = input<ChatSessionDTO[]>([]);
  chatSummaries: ChatSessionDTO[] = [];
  // state
  profile = this.authService.profile;
  userName = computed(() => {
    const profileValue = this.profile();
    return `${profileValue?.givenName} ${profileValue?.lastName}`;
  });
  userIgn: string = 'IGN 1';
  userPoints: number = 1000;
  userProfilePictureUrl: string | null = null;

  getChatHistory() {
    this.chatService.getChatHistory().then((response) => {
      this.chatSummaries = response.data;
    });
  }

  createNewChat() {
    this.chatService.createChat().then((response) => {
      const data = response.data;
      console.debug('Chat Created successfully');
      this.toastService.show('Chat creado exitosamente', '');
      this.chatSummaries.push(data);
      this.router.navigate(['home', 'chat', data.id]);
    });
  }

  deleteChat(chatId: string) {
    this.chatService.deleteChat(chatId).then((response) => {
      console.debug('Chat deleted successfully');
      this.toastService.show('Chat eliminado exitosamente', '');
      const indexToRemove = this.chatSummaries.findIndex(
        (item) => item.id === chatId
      );
      this.chatSummaries.splice(indexToRemove);
      this.router.navigate(['home', 'chat']);
    });
  }

  logout = () => this.authService.logout();

  // Component lifecycle methods
  constructor() {}

  ngOnInit(): void {
    this.getChatHistory();
  }
}
