import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AppToastService } from './app-toast.service';

/**
 * Identifiers of in-flight downloads, so a button can show progress and not
 * start the same file twice. Exposed to templates through `isPending`.
 */
export const reportKey = {
  journal: (gameId: string) => `journal:${gameId}`,
  journals: (userId?: string) => `journals:${userId ?? 'all'}`,
  chat: (chatId: string) => `chat:${chatId}`,
  game: (gameId: string) => `game:${gameId}`,
  gameChat: (chatId: string) => `game-chat:${chatId}`,
  conversations: (userId?: string) => `conversations:${userId ?? 'all'}`,
};

/**
 * Downloads the Excel reports of journals and AI conversations (ROOT/ADMIN).
 *
 * The files are built on the server, which applies the same rank rules as the
 * browsers; this service only fetches the bytes with the session token and
 * hands them to the browser as a download. Bulk downloads leave out `userId`
 * to cover everyone the signed-in account supervises.
 */
@Injectable({
  providedIn: 'root',
})
export class ReportService {
  private readonly http = inject(HttpClient);
  private readonly toastService = inject(AppToastService);
  private readonly baseUrl = `${environment.apiUrl}/reports`;

  private readonly pending = signal<ReadonlySet<string>>(new Set());

  isPending(key: string): boolean {
    return this.pending().has(key);
  }

  downloadJournal(gameId: string) {
    return this.download(
      reportKey.journal(gameId),
      `journals/${gameId}`,
      'bitacora.xlsx',
    );
  }

  downloadJournals(userId?: string) {
    return this.download(
      reportKey.journals(userId),
      'journals',
      'bitacoras.xlsx',
      userId,
    );
  }

  downloadChat(chatId: string) {
    return this.download(
      reportKey.chat(chatId),
      `conversations/chats/${chatId}`,
      'conversacion.xlsx',
    );
  }

  downloadGame(gameId: string) {
    return this.download(
      reportKey.game(gameId),
      `conversations/games/${gameId}`,
      'juego.xlsx',
    );
  }

  downloadGameChat(gameId: string, chatId: string) {
    return this.download(
      reportKey.gameChat(chatId),
      `conversations/games/${gameId}/chats/${chatId}`,
      'juego-intento.xlsx',
    );
  }

  downloadConversations(userId?: string) {
    return this.download(
      reportKey.conversations(userId),
      'conversations',
      'conversaciones.xlsx',
      userId,
    );
  }

  private async download(
    key: string,
    path: string,
    fallbackFilename: string,
    userId?: string,
  ): Promise<void> {
    if (this.isPending(key)) return;
    this.setPending(key, true);
    try {
      let params = new HttpParams();
      if (userId) params = params.set('userId', userId);
      const response = await firstValueFrom(
        this.http.get(`${this.baseUrl}/${path}`, {
          params,
          responseType: 'blob',
          observe: 'response',
        }),
      );
      saveBlob(response.body!, filenameFrom(response) ?? fallbackFilename);
    } catch (error) {
      console.error('Error al descargar el reporte:', error);
      this.toastService.show(
        'No se pudo descargar el archivo',
        'Intente nuevamente. Puede que el contenido ya no exista o que no tenga permiso para verlo.',
      );
    } finally {
      this.setPending(key, false);
    }
  }

  private setPending(key: string, isPending: boolean) {
    this.pending.update((current) => {
      const next = new Set(current);
      if (isPending) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
  }
}

/** Reads the server-chosen file name, preferring the UTF-8 form. */
function filenameFrom(response: HttpResponse<Blob>): string | undefined {
  const header = response.headers.get('Content-Disposition');
  if (!header) return undefined;
  const encoded = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // Malformed encoding: fall back to the plain form below.
    }
  }
  return header.match(/filename="([^"]+)"/i)?.[1];
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
