import { Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatSessionDTO } from '../../domain';
import { ChatService } from '../../services';
import { TitleCasePipe } from '@angular/common';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, TitleCasePipe],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit {
  // injections
  private readonly chatService = inject(ChatService);
  private readonly authService = inject(AuthService);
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
  ngOnInit(): void {
    this.getChatHistory();
  }
}
