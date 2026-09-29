import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import {
  Command,
  END,
  interrupt,
  LangGraphRunnableConfig,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { wrapJournalValue } from 'src/game/journal-value';
import { RESPONSE_NODE } from '../tags';
import { dossierMessages } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt, VoiceContract } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 10 de Thesina: Bitácora del Explorador

Objetivo: Consolidar en un solo lugar todos los avances realizados —tema, problemática, objetivos, referencias preliminares y plan de acción— generando un borrador estructurado de la propuesta de grado.

El lugar:
Un claro soleado al final del camino, después de los ríos de ideas y las nieblas de indecisión. En el centro hay una mesa de piedra con compartimientos ocultos: es donde se completa y se sella la Bitácora del Explorador. Aquí el mapa se pliega por última vez.

Este es el final del viaje por Thesina. No hay capítulo siguiente: de aquí en adelante se camina solo.
`;

const manchitaTips = [
  'Una propuesta bien escrita no es larga ni complicada: es clara, lógica y concreta.',
  'Si no puedes explicarle tu proyecto a alguien en 3 minutos, necesitas trabajarlo más.',
  'Recuerda que este no es el final del trabajo de grado, pero sí el mejor punto de partida.',
];

/** Revisions allowed before the draft is sealed as-is. */
const MAX_REVISIONS = 2;

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch20JournalSchema = z.object({
  projectTitle: z
    .string()
    .describe(
      'Título tentativo del proyecto de grado definido por el estudiante',
    ),
  selfReview: z
    .string()
    .describe(
      'Autoevaluación del estudiante: si hay coherencia entre el problema y los objetivos, si todo es desarrollable con lo que tiene, y si un tutor lo entendería',
    ),
  finalReflection: z
    .string()
    .describe(
      'Reflexión final del estudiante sobre lo más difícil del recorrido y lo que aprendió sobre su forma de investigar, crear y decidir',
    ),
});

export function chapter20GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch20JournalSchema,
    20,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);

  /**
   * Messages to replay once the consolidated draft exists.
   *
   * This chapter is the only one that puts a full document into the
   * conversation, and each revision puts another copy there, so replaying the
   * whole history into every node resent the draft several times over for no
   * benefit — these nodes only need the last turn or two. The draft is passed
   * once, explicitly, to the two nodes that actually revise it.
   *
   * A smaller prompt is also less exposed to Azure's content filter, which
   * scores the entire prompt and rejects the request outright when any part of
   * it trips a category. That is a mitigation, not a fix: the filter scores the
   * student's own words, so bounding the history cannot prevent a rejection.
   * `src/llm/content-filter.ts` handles the rejection itself.
   */
  const recentTurns = (state: StateType, n = 2) => state.messages.slice(-n);

  /** The current draft as a single message, for the nodes that revise it. */
  const draftMessage = (state: StateType) =>
    state.consolidatedDraft
      ? [
          new SystemMessage(
            `Borrador consolidado actual:\n\n${state.consolidatedDraft}`,
          ),
        ]
      : [];

  // ─── Node: chapterIntro ──────────────────────────────────────────────
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      [
        'system',
        `Acabas de llegar con {nickname} al claro soleado. Muéstrale la mesa de
        piedra con los compartimientos ocultos, y saca tu mapa para plegarlo
        por última vez delante de él.

        Puedes decirle algo similar a este guión:

        # Guion

        Hasta aquí te acompaño. Todo lo que necesitabas construir, ya lo tienes
        en tus manos. Este documento no es solo un resumen: es tu brújula
        escrita. Otros necesitarán mi ayuda, pero tú… ya sabes leer el
        territorio.

        Dile con serenidad que hasta aquí lo acompañas y que todo lo que
        necesitaba construir ya lo tiene. Anuncia que vas a reunir su recorrido
        en un solo documento para que lo revise.

        No hagas preguntas todavía.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: consolidateDraft ──────────────────────────────────────────
  // Assembles the proposal from the dossier only. The prompt is explicit that
  // gaps must be marked, not invented: this document is the deliverable the
  // student hands to a tutor.
  const consolidateDraft = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Redacta el borrador consolidado de su propuesta de grado,
        en markdown, con estas siete secciones y en este orden:

        1. Título tentativo del proyecto
        2. Enunciado temático y problemática refinada
        3. Objetivo general y objetivos específicos
        4. Ideas de solución o enfoque creativo preferido
        5. Actividades de campo y recursos
        6. Cronograma global
        7. Referencias bibliográficas preliminares (mínimo 3, en APA 7)

        REGLAS ESTRICTAS:
        - Usa ÚNICAMENTE lo que aparece en el registro del estudiante. No
          inventes, no completes, no embellezcas.
        - Donde falte información, escribe literalmente
          "[PENDIENTE: <qué falta>]" en lugar de rellenar.
        - Respeta sus palabras. Puedes ordenar y pulir la redacción, pero no
          cambiar el contenido de sus decisiones.
        - En el título, si no hay uno registrado, escribe
          "[PENDIENTE: definir título]".

        Preséntalo como el documento que se está grabando en la mesa de piedra.
        Después del documento, no preguntes nada todavía.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    const draft =
      typeof response.content === 'string'
        ? response.content
        : JSON.stringify(response.content);
    return { messages: [response], consolidatedDraft: draft };
  };

  // ─── Node: askTitleAndCorrections ────────────────────────────────────
  const askTitleAndCorrections = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...draftMessage(state),
      [
        'system',
        `Pídele dos cosas en una sola intervención:

        1. El **título tentativo** de su proyecto. Este es el único dato que no
           existe en ninguna parte de su recorrido, así que lo necesitas de él.
           Dile que un buen título nombra el objeto y el campo, no es un lema.
        2. Las correcciones que quiera hacerle al borrador: qué está mal, qué
           falta, qué quiere decir de otra manera.

        Si en el borrador quedaron marcas [PENDIENTE: ...], nómbraselas
        explícitamente y pídele que las complete.

        Aclárale que si el borrador le parece bien tal como está, basta con que
        te dé el título y lo diga.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateTitleAndCorrections = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía dar el título tentativo de su proyecto de grado y,
      opcionalmente, correcciones al borrador consolidado.

      Evalúa:
      - hasTitle: propuso un título identificable. Un título nombra el objeto y
        el campo del proyecto; un lema suelto o una sola palabra no basta.
      - wantsChanges: pidió correcciones o completó datos pendientes.

      isValid es true si hasTitle es true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasTitle: z.boolean(),
          wantsChanges: z.boolean(),
          isValid: z.boolean(),
          title: z.string().nullable().describe('El título propuesto'),
          changes: z
            .string()
            .describe('Las correcciones pedidas; vacío si no pidió ninguna'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getTitleAndCorrections (interrupt) ────────────────────────
  const getTitleAndCorrections = async (state: StateType) => {
    const userMessage: string = interrupt('Título y correcciones');
    const result = await validateTitleAndCorrections(userMessage);
    const rounds = state.revisionRounds ?? 0;

    if (!result.isValid) {
      const nudge = await llm.invoke(
        [
          ChapterSystemMessage,
          ...recentTurns(state, 1),
          new HumanMessage(userMessage),
          new SystemMessage(
            `Todavía no tienes un título con el que sellar la bitácora. Pídeselo
            otra vez, dale un ejemplo de estructura a partir de su propio
            proyecto, y comparte este consejo: "${manchitaTips[0]}".`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'askTitleAndCorrections',
        update: { messages: [new HumanMessage(userMessage), nudge] },
      });
    }

    if (result.wantsChanges && rounds < MAX_REVISIONS) {
      return new Command({
        goto: 'reviseDraft',
        update: {
          messages: [new HumanMessage(userMessage)],
          projectTitle: result.title ?? '',
          revisionRounds: rounds + 1,
        },
      });
    }

    return new Command({
      goto: 'askSelfReview',
      update: {
        messages: [new HumanMessage(userMessage)],
        projectTitle: result.title ?? '',
      },
    });
  };

  // ─── Node: reviseDraft ───────────────────────────────────────────────
  const reviseDraft = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...draftMessage(state),
      ...recentTurns(state, 1),
      [
        'system',
        `Vuelve a redactar el borrador completo incorporando el título y las
        correcciones que acaba de pedirte.

        Mantén las siete secciones y el mismo orden. Siguen valiendo las reglas
        estrictas: solo lo registrado o lo que él acaba de aportar, y
        "[PENDIENTE: ...]" donde siga faltando algo.

        Presenta el documento completo otra vez, no solo los cambios.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    const draft =
      typeof response.content === 'string'
        ? response.content
        : JSON.stringify(response.content);
    return { messages: [response], consolidatedDraft: draft };
  };

  // ─── Node: askSelfReview ─────────────────────────────────────────────
  const askSelfReview = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...recentTurns(state, 1),
      [
        'system',
        `El documento está listo. Ahora pídele que lo revise él mismo,
        respondiendo estas tres preguntas en una sola intervención:

        1. ¿Hay coherencia entre el problema y los objetivos?
        2. ¿Todo lo que escribí se puede desarrollar con lo que tengo?
        3. ¿Lo entiendo yo y lo entendería un tutor?

        Insiste en que responda de verdad: si a alguna responde que no, quieres
        saber dónde está la incoherencia. Un "sí" a todo sin mirar no sirve de
        nada.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateSelfReview = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía autoevaluar su propuesta respondiendo si hay
      coherencia entre problema y objetivos, si es desarrollable con lo que
      tiene, y si un tutor lo entendería.

      Es válido si responde las tres con un juicio propio. Si responde que no a
      alguna, debe nombrar dónde está el problema; si responde que sí a todas,
      debe al menos justificar brevemente por qué, no solo afirmarlo.

      Es inválido si está vacío, si responde "sí" tres veces sin ningún
      razonamiento, o si no responde a lo preguntado.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          answersAllThree: z.boolean(),
          hasJudgement: z
            .boolean()
            .describe('true si emite un juicio propio, no solo afirmaciones'),
          missing: z.string().describe('Qué faltó; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getSelfReview (interrupt) ─────────────────────────────────
  const getSelfReview = async (state: StateType) => {
    const userMessage: string = interrupt('Autoevaluación');
    const result = await validateSelfReview(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askFinalReflection',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...recentTurns(state, 1),
        new HumanMessage(userMessage),
        new SystemMessage(
          `La autoevaluación no alcanza: "${result.missing}".
          ${
            result.hasJudgement
              ? ''
              : 'Dile con franqueza que responder "sí" a todo sin mirar no es revisar. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídesela otra vez.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askSelfReview',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askFinalReflection ────────────────────────────────────────
  const askFinalReflection = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...recentTurns(state, 2),
      [
        'system',
        `Lo último antes de sellar la bitácora. Pídele un párrafo libre
        respondiendo:

        - ¿Qué fue lo más difícil de este recorrido?
        - ¿Qué aprendiste sobre tu forma de investigar, crear y decidir?

        Dile que escriba en primera persona y sin fórmulas: esto no lo lee un
        jurado, lo relee él.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateReflection = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía escribir una reflexión personal sobre lo más difícil
      del recorrido y lo que aprendió sobre su forma de trabajar.

      Es válido si habla en primera persona de su propia experiencia, aunque sea
      breve. Es inválido si está vacío, si es una frase hecha sin contenido, o
      si no habla de sí mismo.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          isPersonal: z.boolean(),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getFinalReflection (interrupt) ────────────────────────────
  const getFinalReflection = async (state: StateType) => {
    const userMessage: string = interrupt('Reflexión final');
    const result = await validateReflection(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'finishChapter',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...recentTurns(state, 1),
        new HumanMessage(userMessage),
        new SystemMessage(
          `La reflexión se quedó corta o impersonal. Pídesela otra vez con
          calidez, recordándole que esto lo relee él y que no hay respuesta
          correcta. Comparte este consejo: "${manchitaTips[2]}".`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askFinalReflection',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: finishChapter ─────────────────────────────────────────────
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...recentTurns(state, 2),
      [
        'system',
        `Ya selló su bitácora. Este es el final de Thesina. Cierra así, hablándole
        directamente:

        1. Felicítalo por haber llegado hasta aquí, nombrando su título de
           proyecto.
        2. Entrégale la insignia **Forjador de Propuesta** y sus Mofids.
        3. Da el cierre narrativo de Thesina, con este sentido y tus palabras:
           "Has dejado una huella clara en Thesina. Aquí aprendiste a elegir, a
           enfocar, a crear con intención. Ahora debes caminar solo, pero no
           estás solo. Tienes tus decisiones, tus registros y tu visión. Otros
           me esperan... pero tú ya puedes avanzar. Nos veremos en otra
           travesía."
        4. Recuérdale que esto no es el final del trabajo de grado, sino su
           mejor punto de partida, y que consulte siempre con sus profesores.

        No anuncies un capítulo siguiente: no hay. No le ofrezcas continuar.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Node: mergeConsolidatedDraft ────────────────────────────────────
  // The consolidated proposal is the single most important artifact the app
  // produces, so it is stored verbatim rather than being re-summarised by the
  // journal extractor.
  const mergeConsolidatedDraft = (state: StateType) => {
    if (!state.consolidatedDraft) return {};
    return {
      journalData: {
        ...(state.journalData ?? {}),
        consolidatedDocument: wrapJournalValue(
          'consolidatedDocument',
          state.consolidatedDraft,
        ),
      },
    };
  };

  const end_node = async (
    state: StateType,
    config: LangGraphRunnableConfig,
  ) => {
    config.writer!({ chapter_complete: true, journalData: state.journalData });
    return;
  };

  // ─── Graph wiring ────────────────────────────────────────────────────
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('consolidateDraft', consolidateDraft)
    .addNode('askTitleAndCorrections', askTitleAndCorrections)
    .addNode('getTitleAndCorrections', getTitleAndCorrections, {
      ends: ['reviseDraft', 'askSelfReview', 'askTitleAndCorrections'],
    })
    .addNode('reviseDraft', reviseDraft)
    .addNode('askSelfReview', askSelfReview)
    .addNode('getSelfReview', getSelfReview, {
      ends: ['askFinalReflection', 'askSelfReview'],
    })
    .addNode('askFinalReflection', askFinalReflection)
    .addNode('getFinalReflection', getFinalReflection, {
      ends: ['finishChapter', 'askFinalReflection'],
    })
    .addNode('finishChapter', finishChapter)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('mergeConsolidatedDraft', mergeConsolidatedDraft)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'consolidateDraft')
    .addEdge('consolidateDraft', 'askTitleAndCorrections')
    .addEdge('askTitleAndCorrections', 'getTitleAndCorrections')
    .addEdge('reviseDraft', 'askTitleAndCorrections')
    .addEdge('askSelfReview', 'getSelfReview')
    .addEdge('askFinalReflection', 'getFinalReflection')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'mergeConsolidatedDraft')
    .addEdge('mergeConsolidatedDraft', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
