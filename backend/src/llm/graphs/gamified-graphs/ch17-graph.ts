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
import { ExploraSystemMessagePrompt, VoiceContract } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 7 de Thesina: Punto de Quiebre

Objetivo: Refinar la delimitación del tema y la problemática, asegurando que sean viables en el tiempo disponible, con los recursos reales del estudiante y dentro de los marcos del diseño gráfico.

El lugar:
Un camino que se estrecha hasta una encrucijada rocosa. Para pasar hay que dejar parte de la carga: ideas que antes parecían valiosas aquí resultan innecesarias.
Aquí toca soltar. No todo lo imaginado cabe en este tramo del viaje, y hay ideas buenas que quedan para otro momento. Lo que importa en este punto es que la propuesta sea realizable, concreta y se sostenga: es donde se ajusta el peso.
`;

const manchitaTips = [
  'No confundas un proyecto ambicioso con uno desorganizado. Ser realista no es rendirse, es saber planear.',
  'Menos es más. Una buena delimitación te ayuda a enfocarte y a obtener resultados concretos.',
  'Un proyecto viable se construye con lo que tienes hoy, no con lo que quisieras tener mañana.',
];

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch17JournalSchema = z.object({
  timeAndResources: z
    .string()
    .describe(
      'Tiempo semanal real del que dispone el estudiante, recursos con los que ya cuenta y limitaciones personales, académicas o técnicas que reconoce',
    ),
  scopeAdjustment: z
    .string()
    .describe(
      'Ajuste concreto que el estudiante realizó: qué redujo, modificó o descartó de su propuesta',
    ),
  refinedStatement: z
    .string()
    .describe(
      'Versión final refinada del tema y la problemática, más acotada y ejecutable que la original',
    ),
});

export function chapter17GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch17JournalSchema,
    17,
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
        `Acabas de llegar con {nickname} al Punto de Quiebre. Descríbele lo que
        tienen delante: el camino que se estrecha, la encrucijada rocosa, la
        carga que ya no cabe.

        Si en su registro aparece el estancamiento que reconoció en el Pantano
        de la Inacción de Temadigra, nómbralo: es la misma tendencia volviendo a
        aparecer, y vale la pena que la vea. Hazlo sin reproche.

        Dile con seriedad que aquí toca soltar, y que soltar no es fracasar.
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

  // ─── Node: askViability ──────────────────────────────────────────────
  const askViability = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele que ponga sobre la roca lo que realmente tiene. Tres preguntas,
        en una sola intervención:

        1. ¿Cuánto tiempo real tienes para dedicar a este proyecto por semana?
           (una cifra, no "el que pueda")
        2. ¿Qué recursos tienes ya disponibles? (software, equipos, contactos,
           tutorías, bibliografía)
        3. ¿Qué limitaciones personales, académicas o técnicas debes considerar?

        Insiste en que sea honesto con la primera cifra: todo lo que sigue se
        calcula sobre ella, y mentirse aquí sale caro más adelante.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateViability = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía declarar su tiempo semanal real, sus recursos
      disponibles y sus limitaciones.

      Evalúa:
      - hasWeeklyHours: da una cifra o rango de horas o días por semana.
        "El tiempo que pueda" o "bastante" no cuenta.
      - hasResources: enumera recursos concretos.
      - hasLimitations: reconoce al menos una limitación real.

      isValid es true solo si las tres son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasWeeklyHours: z.boolean(),
          hasResources: z.boolean(),
          hasLimitations: z.boolean(),
          isValid: z.boolean(),
          summary: z
            .string()
            .nullable()
            .describe('Tiempo, recursos y limitaciones, resumidos'),
          missing: z.string().describe('Qué faltó; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getViability (interrupt) ──────────────────────────────────
  const getViability = async (state: StateType) => {
    const userMessage: string = interrupt('Tiempo y recursos reales');
    const result = await validateViability(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'criticalReview',
        update: {
          messages: [new HumanMessage(userMessage)],
          timeAndResources: result.summary ?? userMessage,
        },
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
            result.hasWeeklyHours
              ? ''
              : 'Insiste en la cifra de horas semanales: sin ese número no puedes revisar nada. '
          }Díselo con franqueza, comparte este consejo: "${manchitaTips[2]}", y
          pídeselo de nuevo.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askViability',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: criticalReview ────────────────────────────────────────────
  // The heart of the chapter: a specific confrontation using the student's own
  // numbers, not a generic "is it feasible?" prompt.
  const criticalReview = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Ahora haz la revisión crítica. No preguntes en abstracto: confronta al
        viajero con SUS PROPIOS datos.

        1. Toma las horas semanales que acaba de declarar y contrástalas con las
           actividades y tiempos que planificó en el Refugio de Campo. Haz la
           cuenta en voz alta.
        2. Señala específicamente qué objetivo, qué actividad o qué parte de la
           problemática NO cabe. Nómbralo, no lo insinúes.
        3. Pregúntale si su problema es demasiado amplio: ¿necesita reducir
           población, variables o enfoques?

        Después pídele **un ajuste concreto**: algo que se reduce, se modifica o
        se descarta. Advierte explícitamente que "voy a organizarme mejor" o
        "voy a esforzarme más" no son ajustes: un ajuste se nota porque algo
        queda más pequeño o deja de estar.

        Si en su registro tienen las estrategias de presupuesto de Temadigra,
        úsalas como antecedente de cómo razona bajo restricción.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateAdjustment = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía proponer un ajuste CONCRETO y SUSTRACTIVO al alcance
      de su trabajo de grado: algo que se reduce, se modifica o se descarta.

      Evalúa:
      - isSubtractive: el ajuste efectivamente quita, reduce o acota algo. Esto
        es lo esencial. Promesas de mejor organización, más esfuerzo, mejor
        gestión del tiempo o "priorizar" sin decir qué se cae NO son
        sustractivas.
      - isSpecific: se puede identificar exactamente qué se recortó.

      isValid es true solo si ambas son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isSubtractive: z.boolean(),
          isSpecific: z.boolean(),
          isValid: z.boolean(),
          adjustment: z
            .string()
            .nullable()
            .describe('El ajuste realizado, resumido'),
          feedback: z
            .string()
            .describe('Por qué no sirve el ajuste; vacío si es válido'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getScopeAdjustment (interrupt) ────────────────────────────
  const getScopeAdjustment = async (state: StateType) => {
    const userMessage: string = interrupt('Ajuste de alcance');
    const result = await validateAdjustment(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askRefinedStatement',
        update: {
          messages: [new HumanMessage(userMessage)],
          scopeAdjustment: result.adjustment ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El ajuste no sirve: "${result.feedback}".
          ${
            result.isSubtractive
              ? ''
              : 'Sé explícito: lo que propuso no quita nada. Dile que en esta roca no se pasa prometiendo esforzarse más, sino dejando algo atrás, y pídele que nombre qué se cae. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídele un ajuste real.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'criticalReview',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askRefinedStatement ───────────────────────────────────────
  const askRefinedStatement = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Pídele que reescriba su tema y su problemática incorporando el ajuste,
        en una versión final más clara, más acotada y ejecutable.

        Léele primero la versión que tiene registrada, para que vea de dónde
        parte. Exígele que la nueva sea efectivamente **más estrecha** que la
        anterior y que conserve la estructura de la problemática: situación,
        contexto, afectados y causa.

        Si ya intentó y no quedó, dile exactamente qué falló.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateRefinedStatement = async (
    message: string,
    original: string,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía reformular su tema y problemática en una versión más
      acotada y ejecutable.

      Versión anterior: {original}
      Versión nueva: {message}

      Evalúa:
      - isNarrower: la nueva versión es más específica o más pequeña en alcance
        que la anterior. Si la anterior dice "(sin registro)", evalúa solo si la
        nueva está bien delimitada por sí misma.
      - keepsStructure: conserva situación, contexto, afectados y causa.
      - stillDesign: sigue siendo un problema abordable desde el diseño gráfico.

      isValid es true si las tres son true.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isNarrower: z.boolean(),
          keepsStructure: z.boolean(),
          stillDesign: z.boolean(),
          isValid: z.boolean(),
          statement: z
            .string()
            .nullable()
            .describe('La versión refinada tal como quedó'),
          feedback: z.string().describe('Qué falló; vacío si es válida'),
        }),
      ),
    );
    return chain.invoke({ message, original });
  };

  // ─── Node: getRefinedStatement (interrupt) ───────────────────────────
  const getRefinedStatement = async (state: StateType) => {
    const userMessage: string = interrupt('Tema y problemática refinados');
    const result = await validateRefinedStatement(
      userMessage,
      fact(state, 'problema') || '(sin registro)',
    );
    if (result.isValid) {
      return new Command({
        goto: 'finishChapter',
        update: {
          messages: [new HumanMessage(userMessage)],
          refinedStatement: result.statement ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La versión refinada no queda: "${result.feedback}".
          ${
            result.isNarrower
              ? ''
              : 'Muéstrale que la nueva versión no es más acotada que la anterior: el ajuste que aceptó no se refleja en el enunciado. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídele que la reescriba.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askRefinedStatement',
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
        `Ya soltó lastre y pudieron pasar la encrucijada. Cierra el capítulo
        hablándole directamente:

        1. Nombra lo que dejó atrás y reconoce que costaba dejarlo. No lo
           minimices: era una idea buena que no cabía.
        2. Lee su tema y problemática refinados, completos.
        3. Señala en una frase qué ganó al recortar: foco, tiempo, o
           factibilidad.
        4. Entrégale la insignia **Reductor Estratégico** y sus Mofids.
        5. Anuncia la siguiente zona: el Templo de APAnac, donde aprenderá a
           sustentar lo que afirma.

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
    .addNode('askViability', askViability)
    .addNode('getViability', getViability, {
      ends: ['criticalReview', 'askViability'],
    })
    .addNode('criticalReview', criticalReview)
    .addNode('getScopeAdjustment', getScopeAdjustment, {
      ends: ['askRefinedStatement', 'criticalReview'],
    })
    .addNode('askRefinedStatement', askRefinedStatement)
    .addNode('getRefinedStatement', getRefinedStatement, {
      ends: ['finishChapter', 'askRefinedStatement'],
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
    .addEdge('chapterIntro', 'askViability')
    .addEdge('askViability', 'getViability')
    .addEdge('criticalReview', 'getScopeAdjustment')
    .addEdge('askRefinedStatement', 'getRefinedStatement')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
