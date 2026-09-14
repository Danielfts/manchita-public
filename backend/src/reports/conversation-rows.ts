import { Interaction } from 'src/chats/dto/interaction';
import { markdownToPlainText, reactionLabel } from './report-format';

export type ConversationKind = 'qna' | 'game';

/** One message of a conversation, as a spreadsheet row. */
export interface MessageRow {
  /** 1-based position among the rows emitted for the conversation. */
  order: number;
  speaker: string;
  text: string;
  reaction: string;
  comment: string;
}

/**
 * Plain-text list of the documents a `retrieve` tool call returned, one per
 * line and de-duplicated ("guia.pdf (pág. 3)").
 */
function describeSources(artifact: unknown): string {
  if (!Array.isArray(artifact)) return '';
  const names = new Set<string>();
  for (const document of artifact as unknown[]) {
    const metadata = (
      document as {
        metadata?: { source?: unknown; loc?: { pageNumber?: unknown } };
      } | null
    )?.metadata;
    if (typeof metadata?.source !== 'string' || !metadata.source.trim()) {
      continue;
    }
    const file = metadata.source.split(/[\\/]/).pop()!;
    const page = metadata.loc?.pageNumber;
    names.add(
      typeof page === 'string' || typeof page === 'number'
        ? `${file} (pág. ${page})`
        : file,
    );
  }
  return [...names].map((name) => `• ${name}`).join('\n');
}

/**
 * Who said a message and what it says, or null for entries the chat UI does
 * not show either (generated titles, streaming chunks, the empty prompt that
 * opens a game chapter).
 */
function describeInteraction(
  interaction: Interaction,
  kind: ConversationKind,
): { speaker: string; text: string } | null {
  const content =
    typeof interaction.content === 'string' ? interaction.content.trim() : '';

  switch (interaction.type) {
    case 'human':
      return content ? { speaker: 'Estudiante', text: content } : null;
    case 'ai':
      if (!content) return null;
      return {
        speaker:
          interaction.name === 'cutscene_message'
            ? 'Manchita (narración)'
            : kind === 'qna'
              ? 'Asistente (IA)'
              : 'Manchita (IA)',
        text: markdownToPlainText(content),
      };
    case 'tool': {
      if (interaction.name !== 'retrieve') return null;
      const sources = describeSources(interaction.artifact);
      return sources ? { speaker: 'Fuentes consultadas', text: sources } : null;
    }
    default:
      return null;
  }
}

export function threadToMessageRows(
  thread: Interaction[] | null | undefined,
  kind: ConversationKind,
): MessageRow[] {
  const rows: MessageRow[] = [];
  for (const interaction of Array.isArray(thread) ? thread : []) {
    const described = describeInteraction(interaction, kind);
    if (!described) continue;
    rows.push({
      order: rows.length + 1,
      ...described,
      reaction: reactionLabel(interaction.reaction),
      comment: interaction.comment?.trim() ?? '',
    });
  }
  return rows;
}
