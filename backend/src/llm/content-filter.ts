import { randomUUID } from 'crypto';
import { Interaction } from 'src/chats/dto/interaction';
import { ReactionType } from 'src/chats/dto/reaction.dto';

/**
 * Recovery for Azure OpenAI's content filter rejecting a student's message.
 *
 * Azure classifies every prompt into hate / sexual / violence / self_harm and
 * rejects the whole request with a 400 when any category lands at or above the
 * configured threshold (Medium by default). The classifier is contextual and
 * false-positives on ordinary academic Spanish: during a chapter-20 playthrough
 * the pair "...sin las señales de pasillo alcanzo." + "tengo el plan B de
 * probar con piezas sostenidas a mano." scored `self_harm: medium`
 * deterministically, while either sentence on its own scored safe.
 *
 * So this is not something prompt wording can prevent — any student can write
 * a sentence that trips it. Left unhandled the 400 escapes the graph and kills
 * the SSE stream mid-chapter, which also left the client's send button
 * disabled for the rest of the session. This turns the crash into an
 * in-narrative nudge to rephrase.
 *
 * When the rejected call is the one that validates the student's answer, that
 * is a full recovery: the node threw before committing its superstep, so the
 * pending `interrupt()` survives and rephrasing resumes exactly where it was.
 *
 * KNOWN LIMITATION: it is not a full recovery when a message clears its
 * validator (a short prompt) and is only rejected by a later node (a longer
 * prompt that replays recent turns). By then the message is committed to
 * `messages` and is resent on every following turn, so the chapter cannot
 * advance no matter what the student writes next. Fixing that means rewinding
 * the thread to its last interrupt checkpoint on a rejection — verified to
 * work by hand, but not wired up here.
 */

/** Azure's error shape, narrowed to what we actually read. */
interface AzureFilterError {
  code?: string;
  status?: number;
  error?: {
    code?: string;
    param?: string;
    innererror?: {
      code?: string;
      content_filter_result?: Record<
        string,
        { filtered?: boolean; severity?: string; detected?: boolean }
      >;
    };
  };
}

export function isContentFilterError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as AzureFilterError;
  return (
    e.code === 'content_filter' ||
    e.error?.code === 'content_filter' ||
    e.error?.innererror?.code === 'ResponsibleAIPolicyViolation'
  );
}

/** The categories that tripped, for the server log — never shown to the student. */
export function contentFilterCategories(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const result = (error as AzureFilterError).error?.innererror
    ?.content_filter_result;
  if (!result) return 'unknown';
  const hits = Object.entries(result)
    .filter(([, v]) => v?.filtered || v?.detected)
    .map(([k, v]) => `${k}:${v?.severity ?? 'detected'}`);
  return hits.length > 0 ? hits.join(',') : 'none';
}

/**
 * What the student sees instead of a dead stream.
 *
 * Deliberately vague about the cause: naming the category would both confuse a
 * student who wrote nothing of the sort and, in the self-harm case, be an
 * alarming thing to tell someone out of nowhere. It stays in Manchita's voice
 * and asks for a rewrite, which is the action that actually recovers.
 */
export function contentFilterInteraction(): Interaction {
  return {
    id: randomUUID(),
    name: 'content_filter_notice',
    type: 'ai',
    reaction: ReactionType.NONE,
    content:
      'Uy, parce, no pude leer ese mensaje: se me atravesó el filtro de ' +
      'seguridad del sistema y no me dejó procesarlo. No es nada que hayas ' +
      'hecho mal. ¿Me lo escribes otra vez con otras palabras? Tu avance ' +
      'quedó guardado, así que seguimos justo desde aquí.',
  };
}
