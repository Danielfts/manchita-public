import UserDto from './user.dto';

export interface SourceMetadata {
  source: string;
  loc?: {
    lines: {
      from: number | string;
      to: number | string;
    };
    pageNumber: string | number;
  };
}

export interface SourceDocument {
  pageContent: string;
  metadata: SourceMetadata;
}

export interface Interaction {
  name?: string;
  artifact?: SourceDocument[];
  content: string;
  type: 'human' | 'ai' | 'tool' | string;
}

export interface ChatDetailDto {
  name: string;
  thread: Interaction[];
  userId: string;
  user?: UserDto;
}
