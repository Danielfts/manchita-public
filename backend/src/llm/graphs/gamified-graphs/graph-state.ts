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
  // Chapter 2 specific state
  focusArea: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  justificationAggregate: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  justificationAttemptCount: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  justificationRejectionReason: Annotation<string | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  strategyAggregate: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  topics: Annotation<string[]>({
    default: () => [],
    reducer: (a, b) => [...a, ...b],
  }),
  topicConnections: Annotation<string[]>({
    default: () => [],
    reducer: (a, b) => [...a, ...b],
  }),
  // Chapter 7 specific state
  projectContext: Annotation<string>(),
  selectedRoute: Annotation<string>(),
  routeJustification: Annotation<string>(),
  secretRoutePurchased: Annotation<boolean>({
    reducer: (_left, right) => right,
    default: () => false,
  }),
  currentActivity: Annotation<any>(),
  activityResponse: Annotation<string>(),
  finalPremise: Annotation<string>(),
  // Chapter 8 specific state
  currentHelper: Annotation<any>(),
  acceptedHelper: Annotation<any>(),
  rollCount: Annotation<number>(),
  projectAdjustment: Annotation<string>(),
  // Chapter 9 specific state
  declaredMethodology: Annotation<string>(),
  scenarioIndex: Annotation<number>(),
  currentScenario: Annotation<any>(),
  scenarioResponses: Annotation<string[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  finalAssessment: Annotation<string>(),
  // Chapter 10 specific state
  proposalPresentation: Annotation<string>(),
  questionIndex: Annotation<number>(),
  currentQuestion: Annotation<any>(),
  guardianResponses: Annotation<string[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  finalEvaluation: Annotation<string>(),
  // Journal entry extracted at chapter completion
  journalData: Annotation<Record<string, unknown> | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  // Mofid currency system (available across all chapters)
  mofidBalance: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  mofidTransactions: Annotation<
    Array<{
      amount: number;
      reason: string;
      timestamp: number;
    }>
  >({
    reducer: (_left, right) => right,
    default: () => [],
  }),
});
export type StateType = typeof StateAnnotation.State;
