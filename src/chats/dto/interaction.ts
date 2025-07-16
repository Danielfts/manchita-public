import { ReactionType } from './reaction.dto';

export type Interaction = {
  id: string | undefined;
  content: string;
  type: string; //'human' | 'ai' | 'tool';
  name: string;
  artifact: object;
  reaction: ReactionType;
};
