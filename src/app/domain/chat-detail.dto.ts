import { SafeHtml } from '@angular/platform-browser';
import UserDto from './user.dto';

export interface SourceMetadata {
  source: string;
  loc?: {
    lines: {
      from: number | string;
      to: number | string;
    };
    pageNumber?: string | number;
  };
  topic?: string;
  question?: string;
  answer?: string;
}

export interface SourceDocument {
  pageContent: string;
  metadata: SourceMetadata;
}

export enum ReactionType {
  LIKE = 'like',
  DISLIKE = 'dislike',
  NONE = 'none',
}

export interface Interaction {
  id: string | undefined;
  name?: string;
  content: string;
  artifact?: SourceDocument[];
  type: 'human' | 'ai' | 'tool' | 'ai-chunk' | 'human-options';
  reaction: ReactionType;
  comment?: string;
}

export interface ParsedInteraction extends Interaction {
  htmlContent: SafeHtml;
}

export interface ChatDetailDto {
  name: string;
  thread: Interaction[];
  userId: string;
  user?: UserDto;
}
