import UserDto from './user.dto';

export interface Interaction {
  content: string;
  type: 'human' | 'ai' | 'tool' | string;
  index?: number;
}

export interface ChatDetailDto {
  name: string;
  thread: Interaction[];
  userId: string;
  user?: UserDto;
}
