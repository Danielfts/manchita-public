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
  // ─── Story 2 (Thesina) ────────────────────────────────────────────
  // Chapter 11 specific state
  explorerRole: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  projectPurpose: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  personalStrengths: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  entryEmotion: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  // Chapter 12 specific state
  selectedKeywords: Annotation<string[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  tentativeTopic: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  // Chapter 13 specific state
  workingTopic: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  problemStatement: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  problemType: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  disciplinaryAttempts: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  disciplinaryAnswers: Annotation<boolean[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  // Chapter 14 specific state
  generalObjective: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  specificObjectives: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  // Chapter 15 specific state
  challengeQuestions: Annotation<string[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  favoriteIdea: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  // Chapter 16 specific state
  activityIndex: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  activityPlans: Annotation<string[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  // Chapter 17 specific state
  timeAndResources: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  scopeAdjustment: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  refinedStatement: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  // Chapter 18 specific state
  fragmentIndex: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  fragmentScore: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  citationIndex: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  citationAttempts: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  citationSuccesses: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  // Chapter 19 specific state
  globalSchedule: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  coherenceRounds: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  // Chapter 20 specific state
  consolidatedDraft: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  projectTitle: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  revisionRounds: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  // Cross-chapter carry-over dossier (story 2 only).
  // Populated by buildStudentDossier() and spread in via persistentState; see
  // backend/src/game/student-dossier.ts.
  studentDossier: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  dossierFacts: Annotation<Record<string, string>>({
    reducer: (_left, right) => right,
    default: () => ({}),
  }),
  dossierGaps: Annotation<string[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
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
