import UserDto from './user.dto';

export interface Interaction {
  name?: string;
  artifact?: { pageContent: string; metadata: Record<string, any> }[];
  content: string;
  type: 'human' | 'ai' | 'tool' | string;
}

export interface ChatDetailDto {
  name: string;
  thread: Interaction[];
  userId: string;
  user?: UserDto;
}
