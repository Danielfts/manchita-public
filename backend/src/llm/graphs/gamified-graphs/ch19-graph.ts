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
import { RESPONSE_NODE } from '../tags';
import { dossierMessages, fact } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 9 de Thesina: Sala del Tiempo

Objetivo: Guiar al estudiante en la creación de un calendario global de trabajo, distribuyendo entregas, validaciones y revisiones según los tiempos académicos reales y sus propias capacidades.

Narrativa de Viaje:
En la cámara más profunda del Templo de APAnac, el explorador encuentra la Sala del Tiempo. Relojes de arena gigantes giran suspendidos en el aire; constelaciones se reflejan en el suelo. Cada movimiento está vinculado a un ciclo de avance. Manchita Explora enciende una antorcha y le entrega una tabla de planificación.
Le dice: "Todo viaje tiene ritmo. Y este, más que ninguno, necesita fechas claras. Aquí vamos a trazar tu cronograma. No lo subestimes: una propuesta sin fechas es solo una idea flotante. Te enseñaré a marcar el tiempo... antes de que él te marque a ti."
`;

const manchitaTips = [
  'Planificar no es adivinar. Es prever con inteligencia. Las fechas no son castigos: son puntos de control.',
  'Sé flexible, pero no irresponsable. Siempre habrá cambios, pero necesitas un plan de base.',
  'No trabajes toda la última semana. El diseño necesita iteración. Y eso... toma tiempo.',
];

/** The five stages every schedule has to account for. */
const scheduleStages = [
  'Recolección de información',
  'Diseño y prototipado',
  'Validación y pruebas',
  'Revisión y ajustes',
  'Entrega y defensa',
];

/** Coherence rounds before Manchita accepts the schedule with reservations. */
const MAX_COHERENCE_ROUNDS = 2;

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt,
);

const ch19JournalSchema = z.object({
  academicMilestones: z
    .string()
    .describe(
      'Fechas de entrega parcial y final, tutorías, presentaciones y revisiones que el estudiante identificó',
    ),
  globalSchedule: z
    .string()
    .describe(
      'Cronograma general del proyecto con sus etapas, tiempos estimados, fechas límite y tareas específicas',
    ),
  riskWeek: z
    .string()
    .describe(
      'Semana crítica identificada por el estudiante y la razón por la que lo es',
    ),
  contingencyPlan: z
    .string()
    .describe(
      'Cómo se adaptará el estudiante si surgen imprevistos en esa semana crítica',
    ),
  scheduleCoherence: z
    .string()
    .describe(
      'Observación de Manchita Explora sobre la coherencia del cronograma con lo planteado en el Refugio de Campo y el Punto de Quiebre',
    ),
});

export function chapter19GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch19JournalSchema,
    19,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);

  // ─── Node: chapterIntro ──────────────────────────────────────────────
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      [
        'system',
        `Narra la llegada de {nickname} a la Sala del Tiempo, en la cámara más
        profunda del templo: los relojes de arena gigantes suspendidos, las
        constelaciones reflejadas en el suelo, la antorcha que enciendes. Le
        entregas una tabla de planificación.

        Adviértele que aquí vas a comparar lo que escriba con lo que ya
        planificó en el Refugio de Campo y con los recortes que aceptó en el
        Punto de Quiebre. Si no cuadran, se lo vas a decir con sus propios
        números.

        No pidas todavía el cronograma.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: askAcademicMilestones ─────────────────────────────────────
  const askAcademicMilestones = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele que fije los puntos que no dependen de él. En una sola
        intervención:

        1. ¿Cuáles son las fechas de entrega parcial y final de su proyecto?
        2. ¿Qué espacios clave tiene marcados: tutorías, presentaciones,
           revisiones?

        Insiste en que necesitas al menos la fecha de entrega final: sin ese
        punto de llegada no se puede trazar nada. Si no la sabe con exactitud,
        pídele la semana aproximada.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateMilestones = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía indicar sus hitos académicos: entrega final, entregas
      parciales y espacios de revisión.

      Evalúa:
      - hasFinalDate: indica una fecha o semana de entrega final, aunque sea
        aproximada.
      - hasCheckpoints: menciona al menos un espacio intermedio (tutoría,
        revisión, entrega parcial).

      isValid es true si hasFinalDate es true. hasCheckpoints suma pero no
      bloquea.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasFinalDate: z.boolean(),
          hasCheckpoints: z.boolean(),
          isValid: z.boolean(),
          milestones: z.string().nullable().describe('Los hitos, resumidos'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getAcademicMilestones (interrupt) ─────────────────────────
  const getAcademicMilestones = async (state: StateType) => {
    const userMessage: string = interrupt('Hitos académicos');
    const result = await validateMilestones(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askGlobalSchedule',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Falta la fecha de entrega final, y sin ese punto de llegada los
          relojes no arrancan. Pídesela de nuevo, aceptando una semana
          aproximada, y comparte este consejo: "${manchitaTips[0]}".`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askAcademicMilestones',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askGlobalSchedule ─────────────────────────────────────────
  const askGlobalSchedule = async (state: StateType) => {
    const stages = scheduleStages.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      new SystemMessage(`Etapas que debe cubrir el cronograma:\n${stages}`),
      [
        'system',
        `Pídele que construya el cronograma cubriendo las cinco etapas indicadas
        arriba. Para cada una necesitas cuatro cosas:

        - Tiempo estimado (semanas o días)
        - Fecha límite
        - Tareas específicas
        - Recursos o apoyos necesarios

        Si en su registro está el cronograma preliminar del Refugio de Campo,
        recuérdaselo: esto no se inventa de cero, se afina sobre aquello.

        Si ya intentó y quedó incompleto, dile exactamente qué etapa falta.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateScheduleStructure = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía construir un cronograma con cinco etapas:
      recolección de información, diseño y prototipado, validación y pruebas,
      revisión y ajustes, y entrega y defensa. Cada una con tiempo estimado,
      fecha límite, tareas y recursos.

      Evalúa:
      - stagesCovered: cuántas de las cinco etapas aparecen.
      - allHaveDuration: todas las etapas presentes tienen un tiempo estimado.
      - hasDeadlines: al menos la mayoría tiene fecha límite.

      isValid es true si stagesCovered es 5, allHaveDuration es true y
      hasDeadlines es true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          stagesCovered: z.number(),
          allHaveDuration: z.boolean(),
          hasDeadlines: z.boolean(),
          isValid: z.boolean(),
          schedule: z
            .string()
            .nullable()
            .describe('El cronograma tal como quedó'),
          missing: z.string().describe('Qué falta; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getGlobalSchedule (interrupt) ─────────────────────────────
  const getGlobalSchedule = async (state: StateType) => {
    const userMessage: string = interrupt('Cronograma global');
    const result = await validateScheduleStructure(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'coherenceReview',
        update: {
          messages: [new HumanMessage(userMessage)],
          globalSchedule: result.schedule ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Al cronograma le falta: "${result.missing}". Díselo con precisión,
          comparte este consejo: "${manchitaTips[2]}", y pídele que lo complete.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askGlobalSchedule',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Validator: checkCoherence ───────────────────────────────────────
  // The cross-chapter check the script names explicitly.
  const checkCoherence = async (
    schedule: string,
    fieldActivities: string,
    preliminarySchedule: string,
    timeAndResources: string,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Compara el cronograma global de un estudiante con lo que ya había
      planificado antes en su proyecto de grado.

      CRONOGRAMA GLOBAL NUEVO:
      {schedule}

      ACTIVIDADES PLANIFICADAS ANTES (Refugio de Campo):
      {fieldActivities}

      CRONOGRAMA PRELIMINAR (Refugio de Campo):
      {preliminarySchedule}

      TIEMPO Y RECURSOS REALES DECLARADOS (Punto de Quiebre):
      {timeAndResources}

      Busca contradicciones concretas, por ejemplo: una actividad a la que antes
      dio tres semanas y ahora le da una; una actividad planificada antes que
      desapareció sin explicación; un total que excede las horas semanales que
      declaró tener; una etapa que termina después de la entrega final.

      Para cada conflicto, descríbelo citando los números o nombres de ambos
      lados, para que el estudiante pueda verificarlo.

      Si alguna sección dice "(sin registro)", no la uses para juzgar.
      Si no hay contradicciones relevantes, coherent es true y conflicts vacío.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          coherent: z.boolean(),
          conflicts: z
            .array(z.string())
            .describe('Contradicciones concretas, citando ambos lados'),
        }),
      ),
    );
    return chain.invoke({
      schedule,
      fieldActivities,
      preliminarySchedule,
      timeAndResources,
    });
  };

  // ─── Node: coherenceReview ───────────────────────────────────────────
  const coherenceReview = async (state: StateType) => {
    const result = await checkCoherence(
      state.globalSchedule || '(sin registro)',
      fact(state, 'actividades') || '(sin registro)',
      fact(state, 'cronogramaPreliminar') || '(sin registro)',
      fact(state, 'tiempoRecursos') || '(sin registro)',
    );
    const rounds = state.coherenceRounds ?? 0;
    const exhausted = rounds >= MAX_COHERENCE_ROUNDS;

    if (result.coherent) {
      const response = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          new SystemMessage(
            `El cronograma es coherente con lo planificado antes. Confírmalo
            nombrando una o dos correspondencias concretas que revisaste, para
            que se note que de verdad comparaste, y pasa adelante.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'askRiskWeek',
        update: { messages: [response] },
      });
    }

    const conflictList = result.conflicts.map((c) => `- ${c}`).join('\n');
    const response = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new SystemMessage(
          `Encontraste estas contradicciones entre el cronograma nuevo y lo
          planificado antes:\n${conflictList}\n\n` +
            (exhausted
              ? `Ya revisaron esto ${rounds} veces. Nómbrale las contradicciones
                 que quedan, con los números de ambos lados, dile que las dejas
                 anotadas en su bitácora para que las revise con su asesor, y
                 sigue adelante sin trabar el viaje.`
              : `Nómbraselas una por una, citando los números de ambos lados
                 para que pueda verificarlo. No se las resuelvas tú: pídele que
                 ajuste el cronograma y te lo devuelva corregido.`),
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );

    if (exhausted) {
      return new Command({
        goto: 'askRiskWeek',
        update: { messages: [response] },
      });
    }
    return new Command({
      goto: 'getScheduleFix',
      update: { messages: [response], coherenceRounds: rounds + 1 },
    });
  };

  // ─── Node: getScheduleFix (interrupt) ────────────────────────────────
  const getScheduleFix = async (_state: StateType) => {
    const userMessage: string = interrupt('Cronograma corregido');
    const result = await validateScheduleStructure(userMessage);
    return new Command({
      goto: 'coherenceReview',
      update: {
        messages: [new HumanMessage(userMessage)],
        globalSchedule: result.schedule ?? userMessage,
      },
    });
  };

  // ─── Node: askRiskWeek ───────────────────────────────────────────────
  const askRiskWeek = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Última parada en la sala. Pídele que señale al menos una **semana
        crítica** de su cronograma: aquella donde se le junta la carga
        académica, hay festivos, ferias, viajes o entregas de otras materias.

        Y pídele que diga cómo se adaptará si en esa semana algo sale mal.
        Insiste en que necesitas un plan, no un buen deseo: qué mueve, qué
        recorta o a quién pide ayuda.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateRiskWeek = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía identificar una semana crítica de su cronograma, con
      su causa, y proponer cómo se adaptaría ante imprevistos.

      Evalúa:
      - hasWeek: identifica un momento concreto del cronograma.
      - hasCause: explica por qué esa semana es crítica.
      - hasAdaptation: propone una acción concreta, no una intención genérica
        como "me organizaré mejor" o "trabajaré más duro".

      isValid es true solo si las tres son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasWeek: z.boolean(),
          hasCause: z.boolean(),
          hasAdaptation: z.boolean(),
          isValid: z.boolean(),
          missing: z.string().describe('Qué faltó; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getRiskWeek (interrupt) ───────────────────────────────────
  const getRiskWeek = async (state: StateType) => {
    const userMessage: string = interrupt('Semana crítica');
    const result = await validateRiskWeek(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'finishChapter',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Falta esto: "${result.missing}".
          ${
            result.hasAdaptation
              ? ''
              : 'Insiste en que "me organizo mejor" no es un plan: necesitas saber qué mueve, qué recorta o a quién le pide ayuda. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídeselo de nuevo.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askRiskWeek',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: finishChapter ─────────────────────────────────────────────
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Los relojes de arena se acompasan. Cierra el capítulo:

        1. Repite el cronograma en una lista breve, etapa por etapa con su
           fecha.
        2. Nombra la semana crítica y el plan de contingencia.
        3. Di explícitamente si el cronograma quedó coherente con el Refugio de
           Campo y el Punto de Quiebre, o qué divergencias quedaron anotadas.
           Esto va a su bitácora.
        4. Entrégale la insignia **Maestro del Tiempo** y sus Mofids.
        5. Anuncia la última zona: la Bitácora del Explorador, donde reunirá
           todo en una sola propuesta.

        No le preguntes si quiere hacer algo más: el capítulo terminó.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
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
    .addNode('askAcademicMilestones', askAcademicMilestones)
    .addNode('getAcademicMilestones', getAcademicMilestones, {
      ends: ['askGlobalSchedule', 'askAcademicMilestones'],
    })
    .addNode('askGlobalSchedule', askGlobalSchedule)
    .addNode('getGlobalSchedule', getGlobalSchedule, {
      ends: ['coherenceReview', 'askGlobalSchedule'],
    })
    .addNode('coherenceReview', coherenceReview, {
      ends: ['askRiskWeek', 'getScheduleFix'],
    })
    .addNode('getScheduleFix', getScheduleFix, {
      ends: ['coherenceReview'],
    })
    .addNode('askRiskWeek', askRiskWeek)
    .addNode('getRiskWeek', getRiskWeek, {
      ends: ['finishChapter', 'askRiskWeek'],
    })
    .addNode('finishChapter', finishChapter)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'askAcademicMilestones')
    .addEdge('askAcademicMilestones', 'getAcademicMilestones')
    .addEdge('askGlobalSchedule', 'getGlobalSchedule')
    .addEdge('askRiskWeek', 'getRiskWeek')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
