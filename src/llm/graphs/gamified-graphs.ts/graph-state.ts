import { BaseMessage } from '@langchain/core/messages';
import { Annotation, messagesStateReducer } from '@langchain/langgraph';

export const StateAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  username: Annotation<string>(),
  userNickname: Annotation<string>(),
  skills: Annotation<string[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  setback: Annotation<string>(),
});
export type StateType = typeof StateAnnotation.State;
