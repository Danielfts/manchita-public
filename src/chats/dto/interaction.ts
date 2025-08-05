import { ReactionType } from './reaction.dto';

export type Interaction = {
  id?: string;
  name: string;
  content: string;
  artifact: object;
  type: string; //'human' | 'ai' | 'tool';
  reaction: ReactionType;
  comment?: string;
};
