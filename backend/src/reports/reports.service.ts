import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Writable } from 'stream';
import { In, Repository } from 'typeorm';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import {
  chatConversationFromRaw,
  chatConversationQuery,
} from 'src/chats/conversation-query';
import { ChatConversationSummaryDto } from 'src/chats/dto/conversation-overview.dto';
import { Chat } from 'src/chats/entities/chat.entity';
import {
  gameAttemptFromRaw,
  gameAttemptQuery,
} from 'src/game/conversation-query';
import { GameAttemptSummary } from 'src/game/dto/game-conversation-overview.dto';
import { GameChat } from 'src/game/entities/game-chat.entity';
import { Game } from 'src/game/entities/game.entity';
import { journalEntryCountSql } from 'src/game/journal-sql';
import {
  ContentOwnerDto,
  toContentOwner,
} from 'src/user/dto/content-owner.dto';
import { User, UserRole } from 'src/user/entities/user.entity';
import { Supervisor, SupervisionService } from 'src/user/supervision.service';
import { MessageRow, threadToMessageRows } from './conversation-rows';
import {
  ChapterInfo,
  JournalFieldRow,
  journalFieldRank,
  readJournal,
} from './journal-rows';
import {
  fullName,
  reportDateStamp,
  roleLabel,
  sentenceCase,
  slugForFilename,
  storyLabel,
  toReportDate,
} from './report-format';
import { ReportCell, ReportColumn, ReportWorkbook } from './report-workbook';

/**
 * A report whose data has been authorised and loaded (or, for bulk reports,
 * whose scope has been authorised), ready to be streamed.
 *
 * Splitting preparation from writing keeps every permission check and 404 in
 * front of the response headers: once `write` starts, the HTTP status is
 * already committed.
 */
export interface PreparedReport {
  filename: string;
  write(output: Writable): Promise<void>;
}

type Details = Array<[string, ReportCell]>;

/** How many threads are loaded per query while streaming a bulk report. */
const THREAD_BATCH_SIZE = 100;

const UNNAMED_GAME = 'Partida sin nombre';
const UNNAMED_CHAT = 'Conversación sin título';

const FILTER_NOTE =
  'Use las flechas de los encabezados de cada hoja para filtrar u ordenar (por ejemplo, por estudiante, capítulo o pregunta).';
const DATE_NOTE = 'Las fechas y horas están en hora de Colombia.';
const LONG_TEXT_NOTE =
  'Excel admite hasta 32.767 caracteres por celda; un texto más largo aparece recortado y lo indica al final.';

const JOURNAL_NOTES = [
  'Cada fila de las entradas es una respuesta registrada en la Bitácora del Explorador al completar un capítulo del juego.',
  'Los mapas conceptuales se guardan como código Mermaid. Para verlos como diagrama, copie el contenido de la celda y péguelo en https://mermaid.live.',
  FILTER_NOTE,
  DATE_NOTE,
  LONG_TEXT_NOTE,
];

const CONVERSATION_NOTES = [
  'Cada fila de las hojas de mensajes es un mensaje, en el orden en que ocurrió (columna «N.°»).',
  'La columna «Quién» indica si el mensaje lo escribió el estudiante o la IA, si es una narración del juego, o si es la lista de documentos que consultó el asistente para responder.',
  'En el juego, un «intento» es cada vez que el estudiante empezó de nuevo la conversación de un capítulo.',
  'Las reacciones y comentarios son los que el estudiante dejó sobre las respuestas del asistente de preguntas.',
  FILTER_NOTE,
  DATE_NOTE,
  LONG_TEXT_NOTE,
];

function ownerColumns<Row>(
  owner: (row: Row) => ContentOwnerDto,
): ReportColumn<Row>[] {
  return [
    { header: 'Nombre', width: 28, value: (row) => fullName(owner(row)) },
    { header: 'Usuario', width: 18, value: (row) => owner(row).ldapUsername },
    { header: 'Correo', width: 28, value: (row) => owner(row).email },
    { header: 'Programa', width: 24, value: (row) => owner(row).program },
    {
      header: 'Semestre',
      width: 10,
      value: (row) => owner(row).semester,
      format: 'integer',
    },
    { header: 'Rol', width: 14, value: (row) => roleLabel(owner(row).role) },
  ];
}

function messageColumns<Row>(
  message: (row: Row) => MessageRow,
): ReportColumn<Row>[] {
  return [
    {
      header: 'N.°',
      width: 7,
      value: (row) => message(row).order,
      format: 'integer',
    },
    { header: 'Quién', width: 22, value: (row) => message(row).speaker },
    {
      header: 'Mensaje',
      width: 100,
      value: (row) => message(row).text,
      format: 'wrap',
    },
  ];
}

function reactionColumns<Row>(
  message: (row: Row) => MessageRow,
): ReportColumn<Row>[] {
  return [
    {
      header: 'Reacción del estudiante',
      width: 16,
      value: (row) => message(row).reaction,
    },
    {
      header: 'Comentario del estudiante',
      width: 40,
      value: (row) => message(row).comment,
      format: 'wrap',
    },
  ];
}

function attemptColumns<Row>(
  attempt: (row: Row) => GameAttemptSummary,
): ReportColumn<Row>[] {
  return [
    {
      header: 'Historia',
      width: 11,
      value: (row) => storyLabel(attempt(row).chapterStory),
    },
    {
      header: 'Capítulo',
      width: 10,
      value: (row) => attempt(row).chapterIndex,
      format: 'integer',
    },
    {
      header: 'Título del capítulo',
      width: 30,
      value: (row) => sentenceCase(attempt(row).chapterTitle),
    },
    {
      header: 'Intento',
      width: 9,
      value: (row) => attempt(row).attemptNumber,
      format: 'integer',
    },
  ];
}

function journalFieldColumns<Row>(
  field: (row: Row) => JournalFieldRow,
): ReportColumn<Row>[] {
  return [
    {
      header: 'Historia',
      width: 11,
      value: (row) => storyLabel(field(row).story),
    },
    {
      header: 'Capítulo',
      width: 10,
      value: (row) => field(row).chapterIndex,
      format: 'integer',
    },
    {
      header: 'Título del capítulo',
      width: 30,
      value: (row) => field(row).chapterTitle,
    },
    { header: 'Pregunta', width: 36, value: (row) => field(row).label },
    {
      header: 'Respuesta',
      width: 100,
      value: (row) => field(row).text,
      format: 'wrap',
    },
  ];
}

function compareOwners(a: ContentOwnerDto, b: ContentOwnerDto): number {
  return (
    a.lastName.localeCompare(b.lastName, 'es') ||
    a.givenName.localeCompare(b.givenName, 'es') ||
    a.ldapUsername.localeCompare(b.ldapUsername, 'es')
  );
}

/**
 * Builds the Excel downloads of journals and AI conversations for ROOT/ADMIN.
 *
 * Every report is scoped by `SupervisionService`, the same strictly-lower-rank
 * rule as the in-app browsers, and bulk reports only include content that
 * exists: games with journal entries and conversations with messages.
 */
@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Game)
    private readonly gameRepository: Repository<Game>,
    @InjectRepository(GameChat)
    private readonly gameChatRepository: Repository<GameChat>,
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    @InjectRepository(Chapter)
    private readonly chapterRepository: Repository<Chapter>,
    private readonly supervision: SupervisionService,
  ) {}

  // ===== Journals =====

  /** One game's journal. */
  async prepareJournalReport(
    gameId: string,
    actorId: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles } =
      await this.supervision.resolveSupervisor(actorId);
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId, user: { role: In(roles) } },
      relations: { user: true, completedChapters: true },
    });
    const chapters = await this.loadChaptersByIndex();

    const owner = toContentOwner(game.user);
    const gameName = game.name || UNNAMED_GAME;
    const fields = readJournal(game.journal, chapters);

    return {
      filename: `bitacora_${slugForFilename(owner.ldapUsername, 'usuario')}_${slugForFilename(game.name, 'partida')}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Bitácora del Explorador',
          [
            ...this.ownerDetails(owner),
            ['Partida', gameName],
            ['Mofids', game.points],
            [
              'Capítulos completados',
              new Set(game.completedChapters.map((item) => item.chapterId))
                .size,
            ],
            [
              'Capítulos con bitácora',
              new Set(fields.map((field) => field.chapterIndex)).size,
            ],
            ['Partida creada', toReportDate(game.createdAt)],
            ['Última actualización', toReportDate(game.updatedAt)],
            ...this.generatedDetails(supervisor),
          ],
          JOURNAL_NOTES,
        );
        await book.addTableSheet(
          'Bitácora',
          journalFieldColumns((row: JournalFieldRow) => row),
          fields,
        );
        await book.commit();
      },
    };
  }

  /**
   * Every journal with entries, of one user or of everyone the actor
   * supervises: a "Resumen" sheet with one row per game and one column per
   * answer, and an "Entradas" sheet with one row per answer.
   */
  async prepareJournalsReport(
    actorId: string,
    userId?: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles, owner } = await this.resolveScope(
      actorId,
      userId,
    );

    const query = this.gameRepository
      .createQueryBuilder('game')
      .innerJoinAndSelect('game.user', 'owner')
      .leftJoinAndSelect('game.completedChapters', 'completion')
      .where('owner.role IN (:...roles)', { roles })
      .andWhere(`${journalEntryCountSql('game')} > 0`)
      .orderBy('owner.lastName', 'ASC')
      .addOrderBy('owner.givenName', 'ASC')
      .addOrderBy('owner.ldapUsername', 'ASC')
      .addOrderBy('game.createdAt', 'ASC');
    if (userId) query.andWhere('owner.id = :userId', { userId });
    const [games, chapters] = await Promise.all([
      query.getMany(),
      this.loadChaptersByIndex(),
    ]);

    const journals = games.map((game) => ({
      owner: toContentOwner(game.user),
      gameName: game.name || UNNAMED_GAME,
      points: game.points,
      completedChapterCount: new Set(
        game.completedChapters.map((item) => item.chapterId),
      ).size,
      createdAt: game.createdAt,
      updatedAt: game.updatedAt,
      fields: readJournal(game.journal, chapters),
    }));
    type JournalGame = (typeof journals)[number];

    // One "Resumen" column per (chapter, question) that appears anywhere.
    const answerColumns = new Map<string, JournalFieldRow>();
    for (const journal of journals) {
      for (const field of journal.fields) {
        const id = `${field.chapterIndex}:${field.key}`;
        if (!answerColumns.has(id)) answerColumns.set(id, field);
      }
    }
    const sortedAnswerColumns = [...answerColumns.values()].sort(
      (a, b) =>
        a.chapterIndex - b.chapterIndex ||
        journalFieldRank(a.key) - journalFieldRank(b.key) ||
        a.key.localeCompare(b.key),
    );

    const summaryColumns: ReportColumn<JournalGame>[] = [
      ...ownerColumns((row: JournalGame) => row.owner),
      { header: 'Partida', width: 24, value: (row) => row.gameName },
      {
        header: 'Mofids',
        width: 10,
        value: (row) => row.points,
        format: 'integer',
      },
      {
        header: 'Capítulos completados',
        width: 14,
        value: (row) => row.completedChapterCount,
        format: 'integer',
      },
      {
        header: 'Capítulos con bitácora',
        width: 14,
        value: (row) =>
          new Set(row.fields.map((field) => field.chapterIndex)).size,
        format: 'integer',
      },
      {
        header: 'Partida creada',
        width: 18,
        value: (row) => toReportDate(row.createdAt),
        format: 'date',
      },
      {
        header: 'Última actualización',
        width: 18,
        value: (row) => toReportDate(row.updatedAt),
        format: 'date',
      },
      ...sortedAnswerColumns.map(
        (column): ReportColumn<JournalGame> => ({
          header: `Cap. ${column.chapterIndex} · ${column.label}`,
          width: 45,
          format: 'wrap',
          value: (row) =>
            row.fields.find(
              (field) =>
                field.chapterIndex === column.chapterIndex &&
                field.key === column.key,
            )?.text,
        }),
      ),
    ];

    type JournalEntry = { journal: JournalGame; field: JournalFieldRow };
    const entries: JournalEntry[] = journals.flatMap((journal) =>
      journal.fields.map((field) => ({ journal, field })),
    );

    const who = owner
      ? slugForFilename(owner.ldapUsername, 'usuario')
      : 'todos';

    return {
      filename: `bitacoras_${who}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Bitácoras del Explorador',
          [
            [
              'Alcance',
              owner
                ? 'Todas las partidas con bitácora de este usuario'
                : 'Todas las partidas con bitácora de los usuarios que puede supervisar',
            ],
            ...(owner ? this.ownerDetails(owner) : []),
            ['Partidas incluidas', journals.length],
            ...this.generatedDetails(supervisor),
          ],
          [
            'La hoja «Resumen» tiene una fila por partida y una columna por cada pregunta de la bitácora; la hoja «Entradas» tiene una fila por respuesta.',
            ...JOURNAL_NOTES,
          ],
        );
        await book.addTableSheet('Resumen', summaryColumns, journals);
        await book.addTableSheet(
          'Entradas',
          [
            ...ownerColumns((row: JournalEntry) => row.journal.owner),
            {
              header: 'Partida',
              width: 24,
              value: (row) => row.journal.gameName,
            },
            ...journalFieldColumns((row: JournalEntry) => row.field),
          ],
          entries,
        );
        await book.commit();
      },
    };
  }

  // ===== Conversations =====

  /** One QnA conversation. */
  async prepareChatReport(
    chatId: string,
    actorId: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles } =
      await this.supervision.resolveSupervisor(actorId);
    const chat = await this.chatRepository.findOneOrFail({
      where: { id: chatId, user: { role: In(roles) } },
      relations: { user: true },
    });

    const owner = toContentOwner(chat.user);
    const messages = threadToMessageRows(chat.thread, 'qna');

    return {
      filename: `conversacion_${slugForFilename(owner.ldapUsername, 'usuario')}_${slugForFilename(chat.name, 'chat')}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Conversación con el asistente de preguntas',
          [
            ...this.ownerDetails(owner),
            ['Conversación', chat.name || UNNAMED_CHAT],
            ['Iniciada', toReportDate(chat.createdAt)],
            ['Última actividad', toReportDate(chat.updatedAt)],
            ...this.generatedDetails(supervisor),
          ],
          CONVERSATION_NOTES,
        );
        await book.addTableSheet(
          'Conversación',
          [
            ...messageColumns((row: MessageRow) => row),
            ...reactionColumns((row: MessageRow) => row),
          ],
          messages,
        );
        await book.commit();
      },
    };
  }

  /** Every chapter attempt of one game. */
  async prepareGameReport(
    gameId: string,
    actorId: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles } =
      await this.supervision.resolveSupervisor(actorId);
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId, user: { role: In(roles) } },
      relations: { user: true },
    });
    const attempts = (await this.loadAttempts(roles, { gameId })).filter(
      (attempt) => attempt.messageCount > 0,
    );
    const owner = toContentOwner(game.user);

    return {
      filename: `juego_${slugForFilename(owner.ldapUsername, 'usuario')}_${slugForFilename(game.name, 'partida')}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Conversaciones del juego',
          [
            ...this.ownerDetails(owner),
            ['Partida', game.name || UNNAMED_GAME],
            ['Mofids', game.points],
            ['Intentos con mensajes', attempts.length],
            ['Partida creada', toReportDate(game.createdAt)],
            ...this.generatedDetails(supervisor),
          ],
          CONVERSATION_NOTES,
        );
        await book.addTableSheet(
          'Resumen',
          this.attemptSummaryColumns(false),
          attempts,
        );
        await book.addTableSheet(
          'Mensajes',
          [
            ...attemptColumns((row: AttemptMessage) => row.attempt),
            ...messageColumns((row: AttemptMessage) => row.message),
          ],
          this.attemptMessages(attempts),
        );
        await book.commit();
      },
    };
  }

  /** One attempt of one chapter of a game. */
  async prepareGameChatReport(
    gameId: string,
    chatId: string,
    actorId: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles } =
      await this.supervision.resolveSupervisor(actorId);
    // Loaded for the whole game: the attempt number is its position among
    // the chapter's attempts.
    const attempts = await this.loadAttempts(roles, { gameId });
    const attempt = attempts.find((item) => item.attemptId === chatId);
    if (!attempt) throw new NotFoundException();
    const chapterAttempts = attempts.filter(
      (item) => item.chapterId === attempt.chapterId,
    ).length;

    const chat = await this.gameChatRepository.findOneOrFail({
      where: { id: chatId },
      select: { id: true, thread: true },
    });
    const messages = threadToMessageRows(chat.thread, 'game');

    return {
      filename: `juego_${slugForFilename(attempt.owner.ldapUsername, 'usuario')}_${slugForFilename(attempt.gameName, 'partida')}_cap${attempt.chapterIndex}_intento${attempt.attemptNumber}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Conversación del juego',
          [
            ...this.ownerDetails(attempt.owner),
            ['Partida', attempt.gameName || UNNAMED_GAME],
            ['Historia', storyLabel(attempt.chapterStory)],
            [
              'Capítulo',
              `${attempt.chapterIndex}. ${sentenceCase(attempt.chapterTitle)}`,
            ],
            ['Intento', `${attempt.attemptNumber} de ${chapterAttempts}`],
            ['Capítulo completado', attempt.chapterCompleted ? 'Sí' : 'No'],
            ['Iniciado', toReportDate(attempt.createdAt)],
            ['Última actividad', toReportDate(attempt.updatedAt)],
            ...this.generatedDetails(supervisor),
          ],
          CONVERSATION_NOTES,
        );
        await book.addTableSheet(
          'Conversación',
          messageColumns((row: MessageRow) => row),
          messages,
        );
        await book.commit();
      },
    };
  }

  /**
   * Every conversation with messages — QnA and game — of one user or of
   * everyone the actor supervises. Threads are streamed in batches.
   */
  async prepareConversationsReport(
    actorId: string,
    userId?: string,
  ): Promise<PreparedReport> {
    const { supervisor, roles, owner } = await this.resolveScope(
      actorId,
      userId,
    );

    const [chatRows, allAttempts] = await Promise.all([
      chatConversationQuery(this.chatRepository, roles, {
        userId,
        onlyWithMessages: true,
      })
        .orderBy('owner.last_name', 'ASC')
        .addOrderBy('owner.given_name', 'ASC')
        .addOrderBy('owner.ldap_username', 'ASC')
        .addOrderBy('chat.created_at', 'ASC')
        .addOrderBy('chat.id', 'ASC')
        .getRawMany<Record<string, unknown>>(),
      this.loadAttempts(roles, { userId }),
    ]);
    const chats = chatRows.map(chatConversationFromRaw);
    const attempts = allAttempts.filter((attempt) => attempt.messageCount > 0);

    type SummaryRow =
      | {
          kind: 'qna';
          owner: ContentOwnerDto;
          chat: ChatConversationSummaryDto;
        }
      | { kind: 'game'; owner: ContentOwnerDto; attempt: GameAttemptSummary };
    const summary: SummaryRow[] = [
      ...chats.map(
        (chat): SummaryRow => ({ kind: 'qna', owner: chat.owner, chat }),
      ),
      ...attempts.map(
        (attempt): SummaryRow => ({
          kind: 'game',
          owner: attempt.owner,
          attempt,
        }),
      ),
    ].sort((a, b) => compareOwners(a.owner, b.owner));

    const summaryColumns: ReportColumn<SummaryRow>[] = [
      ...ownerColumns((row: SummaryRow) => row.owner),
      {
        header: 'Tipo',
        width: 22,
        value: (row) =>
          row.kind === 'qna' ? 'Asistente de preguntas' : 'Juego',
      },
      {
        header: 'Conversación o partida',
        width: 30,
        value: (row) =>
          row.kind === 'qna'
            ? row.chat.chatName || UNNAMED_CHAT
            : row.attempt.gameName || UNNAMED_GAME,
      },
      {
        header: 'Historia',
        width: 11,
        value: (row) =>
          row.kind === 'game' ? storyLabel(row.attempt.chapterStory) : null,
      },
      {
        header: 'Capítulo',
        width: 10,
        format: 'integer',
        value: (row) => (row.kind === 'game' ? row.attempt.chapterIndex : null),
      },
      {
        header: 'Título del capítulo',
        width: 30,
        value: (row) =>
          row.kind === 'game' ? sentenceCase(row.attempt.chapterTitle) : null,
      },
      {
        header: 'Intento',
        width: 9,
        format: 'integer',
        value: (row) =>
          row.kind === 'game' ? row.attempt.attemptNumber : null,
      },
      {
        header: 'Mensajes',
        width: 10,
        format: 'integer',
        value: (row) =>
          row.kind === 'qna' ? row.chat.messageCount : row.attempt.messageCount,
      },
      {
        header: 'Iniciada',
        width: 18,
        format: 'date',
        value: (row) =>
          toReportDate(
            row.kind === 'qna' ? row.chat.createdAt : row.attempt.createdAt,
          ),
      },
      {
        header: 'Última actividad',
        width: 18,
        format: 'date',
        value: (row) =>
          toReportDate(
            row.kind === 'qna' ? row.chat.updatedAt : row.attempt.updatedAt,
          ),
      },
    ];

    const who = owner
      ? slugForFilename(owner.ldapUsername, 'usuario')
      : 'todos';

    return {
      filename: `conversaciones_${who}_${reportDateStamp()}.xlsx`,
      write: async (output) => {
        const book = new ReportWorkbook(output);
        book.addInfoSheet(
          'Conversaciones con los asistentes de IA',
          [
            [
              'Alcance',
              owner
                ? 'Todas las conversaciones con mensajes de este usuario'
                : 'Todas las conversaciones con mensajes de los usuarios que puede supervisar',
            ],
            ...(owner ? this.ownerDetails(owner) : []),
            ['Conversaciones del asistente de preguntas', chats.length],
            ['Intentos de capítulos del juego', attempts.length],
            ...this.generatedDetails(supervisor),
          ],
          [
            'La hoja «Resumen» lista cada conversación; «Asistente de preguntas» y «Juego» contienen sus mensajes.',
            ...CONVERSATION_NOTES,
          ],
        );
        await book.addTableSheet('Resumen', summaryColumns, summary);
        await book.addTableSheet(
          'Asistente de preguntas',
          [
            ...ownerColumns((row: ChatMessage) => row.chat.owner),
            {
              header: 'Conversación',
              width: 30,
              value: (row) => row.chat.chatName || UNNAMED_CHAT,
            },
            ...messageColumns((row: ChatMessage) => row.message),
            ...reactionColumns((row: ChatMessage) => row.message),
          ],
          this.chatMessages(chats),
        );
        await book.addTableSheet(
          'Juego',
          [
            ...ownerColumns((row: AttemptMessage) => row.attempt.owner),
            {
              header: 'Partida',
              width: 24,
              value: (row) => row.attempt.gameName || UNNAMED_GAME,
            },
            ...attemptColumns((row: AttemptMessage) => row.attempt),
            ...messageColumns((row: AttemptMessage) => row.message),
          ],
          this.attemptMessages(attempts),
        );
        await book.commit();
      },
    };
  }

  // ===== Helpers =====

  /**
   * Authorises a bulk report. A `userId` outside the actor's supervision 404s,
   * like every other lookup of content the actor may not read.
   */
  private async resolveScope(actorId: string, userId?: string) {
    const { supervisor, roles } =
      await this.supervision.resolveSupervisor(actorId);
    const owner = userId
      ? toContentOwner(
          await this.userRepository.findOneOrFail({
            where: { id: userId, role: In(roles) },
          }),
        )
      : null;
    return { supervisor, roles, owner };
  }

  private async loadChaptersByIndex(): Promise<Map<number, ChapterInfo>> {
    const chapters = await this.chapterRepository.find({
      select: { id: true, index: true, story: true, title: true },
    });
    return new Map(chapters.map((chapter) => [chapter.index, chapter]));
  }

  private async loadAttempts(
    roles: UserRole[],
    filters: { userId?: string; gameId?: string },
  ): Promise<GameAttemptSummary[]> {
    const rows = await gameAttemptQuery(
      this.gameChatRepository,
      roles,
      filters,
    ).getRawMany<Record<string, unknown>>();
    return rows.map(gameAttemptFromRaw);
  }

  private attemptSummaryColumns(
    withOwner: boolean,
  ): ReportColumn<GameAttemptSummary>[] {
    return [
      ...(withOwner
        ? ownerColumns((row: GameAttemptSummary) => row.owner)
        : []),
      ...attemptColumns((row: GameAttemptSummary) => row),
      {
        header: 'Mensajes',
        width: 10,
        value: (row) => row.messageCount,
        format: 'integer',
      },
      {
        header: 'Capítulo completado',
        width: 12,
        value: (row) => (row.chapterCompleted ? 'Sí' : 'No'),
      },
      {
        header: 'Iniciado',
        width: 18,
        value: (row) => toReportDate(row.createdAt),
        format: 'date',
      },
      {
        header: 'Última actividad',
        width: 18,
        value: (row) => toReportDate(row.updatedAt),
        format: 'date',
      },
    ];
  }

  private async *chatMessages(
    chats: ChatConversationSummaryDto[],
  ): AsyncGenerator<ChatMessage> {
    for (let start = 0; start < chats.length; start += THREAD_BATCH_SIZE) {
      const batch = chats.slice(start, start + THREAD_BATCH_SIZE);
      const threads = await this.chatRepository.find({
        where: { id: In(batch.map((chat) => chat.chatId)) },
        select: { id: true, thread: true },
      });
      const threadById = new Map(threads.map((item) => [item.id, item.thread]));
      for (const chat of batch) {
        for (const message of threadToMessageRows(
          threadById.get(chat.chatId),
          'qna',
        )) {
          yield { chat, message };
        }
      }
    }
  }

  private async *attemptMessages(
    attempts: GameAttemptSummary[],
  ): AsyncGenerator<AttemptMessage> {
    for (let start = 0; start < attempts.length; start += THREAD_BATCH_SIZE) {
      const batch = attempts.slice(start, start + THREAD_BATCH_SIZE);
      const threads = await this.gameChatRepository.find({
        where: { id: In(batch.map((attempt) => attempt.attemptId)) },
        select: { id: true, thread: true },
      });
      const threadById = new Map(threads.map((item) => [item.id, item.thread]));
      for (const attempt of batch) {
        for (const message of threadToMessageRows(
          threadById.get(attempt.attemptId),
          'game',
        )) {
          yield { attempt, message };
        }
      }
    }
  }

  private ownerDetails(owner: ContentOwnerDto): Details {
    return [
      ['Nombre', fullName(owner)],
      ['Usuario', owner.ldapUsername],
      ['Correo', owner.email],
      ['Programa', owner.program],
      ['Semestre', owner.semester],
      ['Rol', roleLabel(owner.role)],
    ];
  }

  private generatedDetails(supervisor: Supervisor): Details {
    return [
      [
        'Descargado por',
        `${fullName(supervisor)} (${supervisor.ldapUsername})`,
      ],
      ['Fecha de descarga', toReportDate(new Date())],
    ];
  }
}

type ChatMessage = { chat: ChatConversationSummaryDto; message: MessageRow };
type AttemptMessage = { attempt: GameAttemptSummary; message: MessageRow };
