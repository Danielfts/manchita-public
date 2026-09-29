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
import { dossierMessages } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt, VoiceContract } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 6 de Thesina: Refugio de Campo

Objetivo: Ayudar al estudiante a organizar sus actividades prácticas —investigación de campo, validaciones, diseño, prototipos y documentación— asignando tiempos y recursos de manera realista.

El lugar:
Un Refugio de Campo en una zona tranquila y protegida del bosque. Hay mapas extendidos sobre una mesa, brújulas, cronómetros, cajas con insumos, café recién hecho y libretas de planificación.
Toda buena expedición necesita logística: aquí no se improvisa, aquí se estructura. Es el sitio para bajar a tierra lo que se tiene en mente — qué se va a hacer, cuándo, con qué y para qué.
`;

const manchitaTips = [
  'Una mala gestión del tiempo puede hacer que un buen proyecto fracase. Planifica como si tu entrega fuera mañana.',
  'No pongas actividades solo por cumplir. Cada acción debe responder a tus objetivos.',
  'Sé realista con lo que puedes hacer. Es mejor una propuesta sólida y viable que una ambiciosa e inacabada.',
];

/** The four families of work every project has to account for. */
const activityFamilies = [
  {
    name: 'Investigación inicial',
    detail:
      'entrevistas, encuestas, observación en campo, revisión bibliográfica',
  },
  {
    name: 'Análisis de referentes',
    detail:
      'proyectos similares, referentes visuales, estado del arte del problema',
  },
  {
    name: 'Propuesta de diseño',
    detail: 'bocetos, prototipos, sistemas gráficos, pruebas de concepto',
  },
  {
    name: 'Ajustes finales y presentación',
    detail: 'correcciones, documentación, montaje y entrega',
  },
];

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch16JournalSchema = z.object({
  fieldActivities: z
    .string()
    .describe(
      'Lista de las actividades prácticas planteadas por el estudiante, con el tiempo estimado, los recursos necesarios y las dificultades previstas de cada una',
    ),
  preliminarySchedule: z
    .string()
    .describe(
      'Orden y secuencia en que el estudiante organizó sus actividades, a modo de línea de tiempo preliminar',
    ),
  keyNeeds: z
    .string()
    .describe(
      'Apoyos docentes, técnicos o comunitarios que el estudiante necesita, y los insumos que debe conseguir pronto',
    ),
  earlyRisks: z
    .string()
    .describe(
      'Riesgos o alertas tempranas que Manchita Explora identificó en la planificación del estudiante',
    ),
});

export function chapter16GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch16JournalSchema,
    16,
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
        `Acabas de llegar con {nickname} al Refugio de Campo. Descríbele dónde
        están: la zona protegida, los mapas sobre la mesa, las brújulas, los
        cronómetros, el café. Entrégale una libreta de planificación.

        Si en su registro hay una metodología declarada en Temadigra o un aliado
        estratégico, nómbralos aquí: la logística tiene que apoyarse en eso, no
        inventarse de cero.

        Explícale que van a recorrer cuatro frentes de trabajo, uno por uno, y
        que de cada uno quieres saber cuatro cosas: qué hará, cuánto tardará,
        qué necesita y qué podría salir mal.

        No preguntes todavía por el primero.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: presentActivity ───────────────────────────────────────────
  // Registered under two names so the loop has a distinct entry point, the
  // same trick ch9 and ch10 use for their indexed loops.
  const presentActivity = async (state: StateType) => {
    const index = state.activityIndex ?? 0;
    const family =
      activityFamilies[Math.min(index, activityFamilies.length - 1)];

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      new SystemMessage(
        `Frente de trabajo ${index + 1} de ${activityFamilies.length}: ` +
          `${family.name} (${family.detail}).`,
      ),
      [
        'system',
        `Pídele al viajero que planifique el frente de trabajo indicado arriba.
        Nómbralo explícitamente y pídele, en una sola intervención, las cuatro
        cosas:

        1. ¿Qué hará exactamente en este frente?
        2. ¿Cuánto tiempo le tomará? (en semanas o días, no "lo que haga falta")
        3. ¿Qué recursos necesita?
        4. ¿Qué dificultades prevé?

        Relaciónalo con sus objetivos y con la idea que eligió en el Reto
        Relámpago, para que no planifique en abstracto.

        Si es un frente posterior al primero, reconoce brevemente lo que ya
        planificó antes de pedir el siguiente.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateActivityPlan = async (message: string, family: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía planificar el frente de trabajo "{family}" de su
      trabajo de grado en diseño gráfico, indicando qué hará, cuánto tiempo le
      tomará, qué recursos necesita y qué dificultades prevé.

      Evalúa:
      - hasWhat: describe acciones concretas, no una intención genérica.
      - hasTime: da una estimación en unidades reales (días, semanas, meses).
      - hasResources: nombra al menos un recurso concreto.
      - hasDifficulty: anticipa al menos una dificultad.

      isValid es true solo si las cuatro son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasWhat: z.boolean(),
          hasTime: z.boolean(),
          hasResources: z.boolean(),
          hasDifficulty: z.boolean(),
          isValid: z.boolean(),
          summary: z
            .string()
            .nullable()
            .describe('Resumen en una línea de lo que planificó'),
          missing: z
            .string()
            .describe('Qué de las cuatro cosas faltó; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message, family });
  };

  // ─── Node: getActivityPlan (interrupt) ───────────────────────────────
  // The loop: advances the index and re-enters presentActivity until every
  // family is planned.
  const getActivityPlan = async (state: StateType) => {
    const index = state.activityIndex ?? 0;
    const family =
      activityFamilies[Math.min(index, activityFamilies.length - 1)];
    const userMessage: string = interrupt(`Plan para ${family.name}`);
    const result = await validateActivityPlan(userMessage, family.name);

    if (!result.isValid) {
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          new HumanMessage(userMessage),
          new SystemMessage(
            `Al plan de "${family.name}" le falta: "${result.missing}".
            ${
              result.hasTime
                ? ''
                : 'Insiste especialmente en el tiempo: sin una estimación en semanas o días no hay logística que valga. '
            }Díselo con calidez, comparte este consejo: "${manchitaTips[2]}", y
            pídele que complete ese frente.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'presentActivity',
        update: { messages: [new HumanMessage(userMessage), tipResponse] },
      });
    }

    const nextIndex = index + 1;
    const plan = `${family.name}: ${result.summary ?? userMessage}`;
    if (nextIndex < activityFamilies.length) {
      return new Command({
        goto: 'presentActivity',
        update: {
          messages: [new HumanMessage(userMessage)],
          activityIndex: nextIndex,
          activityPlans: [plan],
        },
      });
    }
    return new Command({
      goto: 'askSequencing',
      update: {
        messages: [new HumanMessage(userMessage)],
        activityIndex: nextIndex,
        activityPlans: [plan],
      },
    });
  };

  // ─── Node: askSequencing ─────────────────────────────────────────────
  const askSequencing = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Los cuatro frentes están planificados. Ahora pídele que los ordene en
        una línea de tiempo: en qué orden los ejecutará y cuáles pueden
        solaparse.

        Adviértele lo que vas a revisar: que no investigue después de diseñar,
        que no valide antes de tener qué validar, y que el total quepa en el
        tiempo real de un semestre. Si sus estimaciones suman más de lo que
        cabe, se lo vas a decir.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateSequencing = async (message: string, plans: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía ordenar sus cuatro frentes de trabajo en una línea de
      tiempo coherente.

      Frentes que ya planificó:
      {plans}

      Secuencia propuesta: {message}

      Evalúa:
      - hasOrder: se puede leer un orden de ejecución.
      - logicalOrder: la investigación precede al diseño, y la validación
        precede a la entrega final. Un solapamiento justificado es aceptable.
      - fitsSemester: el total es plausible dentro de un semestre académico
        (entre 14 y 20 semanas).

      isValid es true si las tres son true.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasOrder: z.boolean(),
          logicalOrder: z.boolean(),
          fitsSemester: z.boolean(),
          isValid: z.boolean(),
          schedule: z
            .string()
            .nullable()
            .describe('La secuencia tal como quedó'),
          feedback: z
            .string()
            .describe('Qué está mal en la secuencia; vacío si es válida'),
        }),
      ),
    );
    return chain.invoke({ message, plans });
  };

  // ─── Node: getSequencing (interrupt) ─────────────────────────────────
  const getSequencing = async (state: StateType) => {
    const userMessage: string = interrupt('Secuencia de actividades');
    const result = await validateSequencing(
      userMessage,
      (state.activityPlans ?? []).join('\n'),
    );
    if (result.isValid) {
      return new Command({
        goto: 'askExternalNeeds',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La secuencia tiene un problema: "${result.feedback}".
          ${
            result.fitsSemester
              ? ''
              : 'Súmale en voz alta sus propias estimaciones y muéstrale que no caben en un semestre. '
          }Díselo con franqueza, comparte este consejo: "${manchitaTips[0]}", y
          pídele que la reorganice.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askSequencing',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askExternalNeeds ──────────────────────────────────────────
  const askExternalNeeds = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Última parada del refugio. Hazle estas dos preguntas en una sola
        intervención:

        1. ¿Requieres apoyo docente, técnico o comunitario? ¿De quién?
        2. ¿Qué insumos debes conseguir pronto para evitar retrasos, y cuándo
           tendrías que empezar a buscarlos?

        Si en su registro hay un aliado estratégico de Temadigra, recuérdaselo:
        puede ser justamente el apoyo que necesita. Insiste en el "cuándo" de la
        segunda pregunta: un insumo que se pide tarde detiene todo el plan.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateExternalNeeds = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía indicar qué apoyos externos necesita y qué insumos
      debe conseguir pronto, con un momento aproximado.

      Evalúa:
      - hasSupport: nombra un apoyo concreto, o explica razonadamente que no
        necesita ninguno.
      - hasSupplies: nombra al menos un insumo o recurso a conseguir.
      - hasTiming: indica cuándo lo necesitará o cuándo empezará a buscarlo.

      isValid es true si hasSupport y hasSupplies son true. hasTiming suma pero
      no bloquea.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasSupport: z.boolean(),
          hasSupplies: z.boolean(),
          hasTiming: z.boolean(),
          isValid: z.boolean(),
          needs: z
            .string()
            .nullable()
            .describe('Los apoyos e insumos, resumidos'),
          missing: z.string().describe('Qué faltó; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getExternalNeeds (interrupt) ──────────────────────────────
  const getExternalNeeds = async (state: StateType) => {
    const userMessage: string = interrupt('Necesidades externas');
    const result = await validateExternalNeeds(userMessage);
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
          `Falta esto: "${result.missing}". Pídeselo con calidez y comparte este
          consejo: "${manchitaTips[1]}".`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askExternalNeeds',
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
        `Ya organizó su expedición. Cierra el capítulo hablándole directamente:

        1. Recapitula los cuatro frentes con sus tiempos, en una lista breve.
        2. Nombra explícitamente los **riesgos o alertas tempranas** que tú ves
           en su plan: la estimación más optimista, el insumo más frágil, el
           apoyo del que más depende. Esto queda en su bitácora, así que sé
           concreto.
        3. Entrégale la insignia **Gestor de Terreno** y sus Mofids.
        4. Anuncia la siguiente zona: el Punto de Quiebre, donde tendrá que
           soltar parte de la carga para poder seguir.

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
    // Same function, two node names: one entry into the loop, one repeat.
    .addNode('presentFirstActivity', presentActivity)
    .addNode('presentActivity', presentActivity)
    .addNode('getActivityPlan', getActivityPlan, {
      ends: ['presentActivity', 'askSequencing'],
    })
    .addNode('askSequencing', askSequencing)
    .addNode('getSequencing', getSequencing, {
      ends: ['askExternalNeeds', 'askSequencing'],
    })
    .addNode('askExternalNeeds', askExternalNeeds)
    .addNode('getExternalNeeds', getExternalNeeds, {
      ends: ['finishChapter', 'askExternalNeeds'],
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
    .addEdge('chapterIntro', 'presentFirstActivity')
    .addEdge('presentFirstActivity', 'getActivityPlan')
    .addEdge('presentActivity', 'getActivityPlan')
    .addEdge('askSequencing', 'getSequencing')
    .addEdge('askExternalNeeds', 'getExternalNeeds')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
