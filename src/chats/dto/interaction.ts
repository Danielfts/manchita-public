import { ReactionType } from './reaction.dto';

export type Interaction = {
  id?: string;
  content: string;
  type: string; //'human' | 'ai' | 'tool';
  name: string;
  artifact: object;
  reaction: ReactionType;
  comment?: string;
};
