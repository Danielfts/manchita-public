export type Interaction = {
  content: string;
  type: 'human' | 'ai' | string;
  index?: number;
};
