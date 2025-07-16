export type Interaction = {
  id: string | undefined;
  content: string;
  type: string; //'human' | 'ai' | 'tool';
  index?: number;
};
