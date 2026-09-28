import { SystemMessage } from '@langchain/core/messages';
import { StateType } from './graph-state';

/**
 * The student's carry-over dossier as chat messages, ready to splice into a
 * prompt. Empty when there is nothing recorded yet.
 *
 * Always pass the result as message *instances*, never through the
 * `['system', `...${text}...`]` tuple form of `ChatPromptTemplate.fromMessages`:
 * that form runs the f-string parser over the content, and a single `{` or `}`
 * anywhere in the student's own words would throw. Instances are passed through
 * untouched.
 *
 *     const prompt = ChatPromptTemplate.fromMessages([
 *       ChapterSystemMessage,
 *       ...dossierMessages(state),
 *       ...state.messages,
 *       ['system', 'instrucciones estáticas...'],
 *     ]);
 */
export function dossierMessages(state: StateType): SystemMessage[] {
  const dossier = state.studentDossier?.trim();
  return dossier ? [new SystemMessage(dossier)] : [];
}

/**
 * Whether a required fact is missing for this chapter, so a node can ask for it
 * instead of assuming it.
 */
export function isMissing(state: StateType, factId: string): boolean {
  return (state.dossierGaps ?? []).includes(factId);
}

/** A recorded fact, or an empty string when it was never captured. */
export function fact(state: StateType, factId: string): string {
  return state.dossierFacts?.[factId] ?? '';
}
