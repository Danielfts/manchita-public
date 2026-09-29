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
import { shuffleTake } from '../utils';
import { dossierMessages } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 2 de Thesina: Cañón de Signos

Objetivo: Guiar al estudiante en la definición clara del tema central de su trabajo de grado, ayudándole a reflexionar sobre el campo de estudio, la pertinencia del tema y su conexión personal con él.

Narrativa de Viaje:
Manchita Explora y el explorador llegan al Cañón de Signos, un lugar lleno de inscripciones, fragmentos de ideas, nombres de temas, palabras clave y antiguos registros dejados por otros viajeros. Es un espacio de memoria colectiva, pero también de reflexión personal.
Manchita Explora le dice: "Aquí es donde quienes llegaron antes que tú dejaron señales de sus temas. Pero no estás aquí para copiar, sino para encontrar lo que verdaderamente te importa. Mira con atención: cada signo puede ayudarte a descubrir eso que no sabías que ya sabías."
`;

const manchitaTips = [
  'Elegir un tema no es solo una cuestión académica, también es estratégica: piensa en qué quieres aprender más o hacia dónde quieres orientar tu carrera.',
  'Un tema demasiado amplio te va a desbordar. Empieza con lo que conoces o te interesa, y delimítalo poco a poco.',
  'Si no sabes por dónde empezar, revisa trabajos anteriores en tu facultad. No para imitarlos, sino para saber cómo se enfocaron o para proponer una variación, continuación o quizás otro enfoque de abordaje.',
];

/**
 * The wall of signs. A different selection is drawn on each attempt, so
 * replaying the chapter is not a re-read of the same screen.
 */
const signKeywords: Record<string, string[]> = {
  'Áreas del diseño': [
    'identidad visual',
    'tipografía',
    'ilustración',
    'diseño editorial',
    'diseño de información',
    'packaging',
    'motion graphics',
    'diseño de interfaces',
    'señalética',
    'fotografía',
    'diseño especulativo',
    'diseño de servicios',
  ],
  'Problemas sociales y culturales': [
    'memoria histórica',
    'migración',
    'salud mental',
    'medio ambiente',
    'género y equidad',
    'patrimonio y oficios',
    'educación',
    'accesibilidad',
    'consumo responsable',
    'violencia urbana',
    'identidad territorial',
    'derechos de la niñez',
  ],
  'Formatos y medios': [
    'afiche',
    'libro objeto',
    'exposición',
    'app móvil',
    'videojuego',
    'documental',
    'instalación interactiva',
    'fanzine',
    'campaña social',
    'archivo digital',
    'mural',
    'sistema de piezas',
  ],
  Públicos: [
    'niñas y niños',
    'jóvenes universitarios',
    'adultos mayores',
    'comunidades rurales',
    'artesanos',
    'personas con discapacidad visual',
    'docentes',
    'pequeños comerciantes',
    'colectivos culturales',
    'pacientes y cuidadores',
  ],
};

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt,
);

const ch12JournalSchema = z.object({
  selectedKeywords: z
    .string()
    .describe(
      'Palabras clave que el estudiante seleccionó o aportó en el Cañón de Signos',
    ),
  tentativeTopic: z
    .string()
    .describe(
      'Enunciado breve del tema tentativo del trabajo de grado, tal como lo formuló el estudiante',
    ),
  personalConnection: z
    .string()
    .describe(
      'Por qué el tema es importante para el estudiante y a quién beneficiaría el trabajo si se realiza bien',
    ),
  visualCommunicationRationale: z
    .string()
    .describe(
      'Razón por la cual el tema constituye un problema de comunicación visual que debe trabajarse desde el diseño gráfico',
    ),
});

export function chapter12GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch12JournalSchema,
    12,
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
        `Narra la llegada de {nickname} al Cañón de Signos: las paredes de roca
        cubiertas de inscripciones, palabras y registros de viajeros anteriores.

        Si en su registro aparecen conceptos clave del Mirador de Mapeo de
        Temadigra, señálalos como signos que él mismo dejó grabados allí y que
        aquí vuelven a aparecer. Eso conecta las dos etapas.

        Cierra anunciando que va a leer los signos para encontrar su tema.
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

  // ─── Node: presentSignWall ───────────────────────────────────────────
  // Draws a fresh sample of keywords per attempt.
  const presentSignWall = async (state: StateType) => {
    const wall = Object.entries(signKeywords)
      .map(
        ([category, words]) =>
          `**${category}**: ${shuffleTake(words, 6).join(', ')}`,
      )
      .join('\n');

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      new SystemMessage(
        `Estos son los signos visibles en la pared del cañón:\n\n${wall}`,
      ),
      [
        'system',
        `Muéstrale al viajero los signos de la pared, agrupados por categoría,
        tal como aparecen arriba. Preséntalos como inscripciones talladas, no
        como un menú.

        Pídele que elija al menos tres que le resuenen, y aclárale que también
        puede tallar palabras propias si ninguna lo representa.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateKeywords = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El viajero debía elegir al menos tres palabras clave para orientar el tema
      de su trabajo de grado en diseño gráfico.

      Evalúa su mensaje. Es válido si menciona tres o más palabras, conceptos o
      intereses, ya sea tomados de la lista o propios. No exijas que usen las
      palabras exactas de la lista.

      No es válido si menciona menos de tres, si está vacío, o si no responde a
      lo que se le pidió.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z
            .boolean()
            .describe('true si eligió tres o más palabras clave'),
          keywords: z
            .array(z.string())
            .describe('Las palabras clave mencionadas por el estudiante'),
          mentionsDesignField: z
            .boolean()
            .describe(
              'true si al menos una palabra nombra un área, formato o medio del diseño gráfico',
            ),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getKeywords (interrupt) ───────────────────────────────────
  const getKeywords = async (state: StateType) => {
    const userMessage: string = interrupt('Palabras clave seleccionadas');
    const result = await validateKeywords(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'proposeTopicTemplate',
        update: {
          messages: [new HumanMessage(userMessage)],
          selectedKeywords: result.keywords,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El viajero no eligió suficientes signos. Dile con calidez cuántos
          faltan, comparte este consejo adaptado a su caso: "${manchitaTips[2]}"
          y pídele que vuelva a mirar la pared.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'presentSignWall',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: proposeTopicTemplate ──────────────────────────────────────
  const proposeTopicTemplate = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Con las palabras que el viajero eligió, pídele que formule un primer
        enunciado de tema, breve y claro.

        Ofrécele explícitamente esta estructura guía:
        "Me interesa explorar [tema] desde el enfoque de [campo] con énfasis en
        [aspecto]."

        Arma tú un ejemplo usando sus propias palabras clave, para que vea cómo
        se llena la estructura, y aclárale que el ejemplo es solo una muestra:
        el enunciado debe ser suyo.

        Recuérdale que un tema no es lo mismo que un problema: aquí solo se
        nombra el territorio, todavía no el conflicto.

        Si ya intentó antes y su enunciado fue insuficiente, dile con precisión
        qué le faltó.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateTopic = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa el enunciado de tema que propuso un estudiante de diseño gráfico
      para su trabajo de grado.

      Es válido si:
      - Nombra un tema o asunto concreto, no solo un área entera como
        "diseño gráfico" o "publicidad".
      - Se puede identificar un enfoque o énfasis, aunque sea incipiente.

      Es inválido si está vacío, si es solo una palabra suelta, si es tan amplio
      que no delimita nada, o si en realidad enuncia un problema o un objetivo
      en lugar de un tema.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean().describe('true si el enunciado sirve como tema'),
          topic: z
            .string()
            .nullable()
            .describe('El tema enunciado, resumido en una frase'),
          feedback: z
            .string()
            .describe(
              'Si es inválido, qué le falta concretamente; vacío si es válido',
            ),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getTentativeTopic (interrupt) ─────────────────────────────
  const getTentativeTopic = async (state: StateType) => {
    const userMessage: string = interrupt('Tema tentativo');
    const result = await validateTopic(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askRelevance',
        update: {
          messages: [new HumanMessage(userMessage)],
          tentativeTopic: result.topic ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El enunciado de tema todavía no sirve. Esto es lo que le falta:
          "${result.feedback}". Explícaselo con franqueza y calidez, comparte
          este consejo adaptado: "${manchitaTips[1]}", y pídele que reformule
          usando la estructura guía.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'proposeTopicTemplate',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askRelevance ──────────────────────────────────────────────
  const askRelevance = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El viajero ya tiene un tema tentativo. Ahora pídele que responda tres
        preguntas, en una sola intervención:

        1. ¿Por qué este tema es importante para ti?
        2. ¿A quién podría beneficiar este trabajo si se realiza bien?
        3. ¿Por qué es un problema de comunicación visual que debe trabajarse
           desde el diseño?

        Advierte que la tercera es la que más peso tiene: si el tema no se puede
        abordar desde lo visual, más adelante el terreno se lo va a cobrar.

        Si ya respondió y le faltó algo, dile exactamente cuál de las tres
        quedó floja.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateRelevance = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía responder tres preguntas sobre su tema de trabajo de
      grado en diseño gráfico:
      1. Por qué le importa personalmente.
      2. A quién beneficiaría.
      3. Por qué es un problema de comunicación visual.

      Evalúa su respuesta:
      - personalRelevance: responde la primera con una razón argumentada.
        "Me gusta" o "me parece interesante", sin nada más, no cuenta.
      - beneficiary: nombra un público, comunidad o grupo concreto.
      - visualAngle: explica por qué el tema involucra imagen, forma,
        tipografía, composición o experiencia visual.

      isValid es true solo si las tres son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          personalRelevance: z.boolean(),
          beneficiary: z.boolean(),
          visualAngle: z.boolean(),
          isValid: z.boolean().describe('true solo si las tres son true'),
          missing: z
            .string()
            .describe('Qué faltó concretamente; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getRelevance (interrupt) ──────────────────────────────────
  const getRelevance = async (state: StateType) => {
    const userMessage: string = interrupt('Pertinencia del tema');
    const result = await validateRelevance(userMessage);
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
          `A la respuesta del viajero le falta esto: "${result.missing}".
          ${
            result.visualAngle
              ? ''
              : `Insiste especialmente en el ángulo visual: si no puede decir qué se ve mal, qué no se está viendo o qué podría representarse mejor, el tema todavía no es de diseño gráfico. `
          }Díselo con franqueza y calidez, comparte este consejo: "${manchitaTips[0]}", y pídele que complete lo que falta.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askRelevance',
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
        `El viajero encontró su tema entre los signos del cañón. Cierra el
        capítulo:

        1. Repite su enunciado de tema tal como quedó, para que lo vea escrito.
        2. Resume las palabras clave que lo llevaron hasta él y la razón por la
           que le importa.
        3. Entrégale la insignia **Rastreador Temático** y sus Mofids.
        4. Anuncia la siguiente zona: el Páramo de los Perdidos, donde tendrá
           que delimitar la problemática. Advierte que ahí la niebla es espesa y
           que muchos se pierden por confundir el tema con el problema.

        Felicítalo. No le preguntes si quiere hacer algo más: el capítulo
        terminó.`,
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
    .addNode('presentSignWall', presentSignWall)
    .addNode('getKeywords', getKeywords, {
      ends: ['proposeTopicTemplate', 'presentSignWall'],
    })
    .addNode('proposeTopicTemplate', proposeTopicTemplate)
    .addNode('getTentativeTopic', getTentativeTopic, {
      ends: ['askRelevance', 'proposeTopicTemplate'],
    })
    .addNode('askRelevance', askRelevance)
    .addNode('getRelevance', getRelevance, {
      ends: ['finishChapter', 'askRelevance'],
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
    .addEdge('chapterIntro', 'presentSignWall')
    .addEdge('presentSignWall', 'getKeywords')
    .addEdge('proposeTopicTemplate', 'getTentativeTopic')
    .addEdge('askRelevance', 'getRelevance')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
