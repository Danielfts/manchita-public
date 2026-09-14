import { Interaction } from 'src/chats/dto/interaction';
import { ReactionType } from 'src/chats/dto/reaction.dto';
import { threadToMessageRows } from './conversation-rows';
import { ChapterInfo, readJournal } from './journal-rows';
import {
  markdownToPlainText,
  slugForFilename,
  toReportDate,
} from './report-format';

function interaction(overrides: Partial<Interaction>): Interaction {
  return {
    name: 'agent',
    content: '',
    type: 'ai',
    reaction: ReactionType.NONE,
    ...overrides,
  };
}

describe('threadToMessageRows', () => {
  it('keeps what the chat shows and labels who said it', () => {
    const rows = threadToMessageRows(
      [
        // The empty prompt the game sends to open a chapter.
        interaction({ type: 'human', content: '' }),
        interaction({ name: 'cutscene_message', content: 'Hola **viajero**' }),
        interaction({ type: 'tool', name: 'title', content: 'Un título' }),
        interaction({
          type: 'tool',
          name: 'retrieve',
          artifact: [
            { metadata: { source: '/docs/guia.pdf', loc: { pageNumber: 3 } } },
            { metadata: { source: '/docs/guia.pdf', loc: { pageNumber: 3 } } },
            { metadata: { source: 'C:\\docs\\normas.docx' } },
          ],
        }),
        interaction({ type: 'human', content: '  ¿Qué es un anteproyecto?  ' }),
        interaction({
          content: '1. Un documento',
          reaction: ReactionType.DISLIKE,
          comment: ' Muy corto ',
        }),
      ],
      'qna',
    );

    expect(rows).toEqual([
      {
        order: 1,
        speaker: 'Manchita (narración)',
        text: 'Hola viajero',
        reaction: '',
        comment: '',
      },
      {
        order: 2,
        speaker: 'Fuentes consultadas',
        text: '• guia.pdf (pág. 3)\n• normas.docx',
        reaction: '',
        comment: '',
      },
      {
        order: 3,
        speaker: 'Estudiante',
        text: '¿Qué es un anteproyecto?',
        reaction: '',
        comment: '',
      },
      {
        order: 4,
        speaker: 'Asistente (IA)',
        text: '1. Un documento',
        reaction: 'No me gusta',
        comment: 'Muy corto',
      },
    ]);
  });

  it('names the game assistant Manchita and tolerates a missing thread', () => {
    expect(
      threadToMessageRows([interaction({ content: 'Sigamos' })], 'game')[0]
        .speaker,
    ).toBe('Manchita (IA)');
    expect(threadToMessageRows(null, 'game')).toEqual([]);
  });
});

describe('readJournal', () => {
  const chapters = new Map<number, ChapterInfo>([
    [4, { id: 'c4', index: 4, story: 1, title: 'mirador de mapeo' }],
    [11, { id: 'c11', index: 11, story: 2, title: 'ingreso a thesina' }],
  ]);

  it('reads both storage generations and orders answers by chapter', () => {
    const rows = readJournal(
      {
        '11': {
          someNewKey: { kind: 'text', value: 'nuevo', editable: false },
          empty: { kind: 'text', value: null, editable: false },
        },
        '4': {
          conceptMap: {
            kind: 'mmd',
            value: '```mermaid\nflowchart TD\nA-->B\n```',
            editable: false,
          },
          // Written before the { kind, value, editable } envelope existed.
          keyConcepts: 'color, forma',
        },
      },
      chapters,
    );

    expect(rows).toEqual([
      {
        chapterIndex: 4,
        story: 1,
        chapterTitle: 'Mirador de mapeo',
        key: 'keyConcepts',
        label: 'Conceptos clave',
        text: 'color, forma',
      },
      {
        chapterIndex: 4,
        story: 1,
        chapterTitle: 'Mirador de mapeo',
        key: 'conceptMap',
        label: 'Mapa conceptual (código Mermaid)',
        text: 'flowchart TD\nA-->B',
      },
      {
        chapterIndex: 11,
        story: 2,
        chapterTitle: 'Ingreso a thesina',
        key: 'someNewKey',
        label: 'Some new key',
        text: 'nuevo',
      },
    ]);
  });

  it('ignores journals that are not objects', () => {
    expect(readJournal(null, chapters)).toEqual([]);
    expect(readJournal('[]', chapters)).toEqual([]);
  });
});

describe('report formatting', () => {
  it('strips the Markdown the assistant writes', () => {
    expect(
      markdownToPlainText(
        '## Pasos\n**Primero** revisa *el tema*.\n- uno\n- dos\n\n\n\n`código`',
      ),
    ).toBe('Pasos\nPrimero revisa el tema.\n• uno\n• dos\n\ncódigo');
  });

  it('shows timestamps on the Colombian wall clock', () => {
    expect(toReportDate(new Date('2026-09-13T15:30:00Z'))!.toISOString()).toBe(
      '2026-09-13T10:30:00.000Z',
    );
    expect(toReportDate(null)).toBeNull();
  });

  it('builds ASCII file name fragments', () => {
    expect(slugForFilename('Bermúdez Ruiz / 2026', 'x')).toBe(
      'bermudez-ruiz-2026',
    );
    expect(slugForFilename(null, 'partida')).toBe('partida');
  });
});
