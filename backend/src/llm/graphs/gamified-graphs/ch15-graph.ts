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
import { ExploraSystemMessagePrompt, VoiceContract } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 5 de Thesina: Reto Relámpago

Objetivo: Estimular al estudiante a generar múltiples ideas o enfoques rápidamente, saliendo de su zona de confort creativa, sin necesidad de realizar una investigación profunda en esta etapa.

El lugar:
Una fogata improvisada en un claro del bosque, al caer la noche. Sobre una manta hay una baraja desgastada con cartas marcadas: es un juego de retos.
Con el tema, el problema y el rumbo ya definidos, esta parada sirve para sacudir la mente. Aquí no hay respuestas correctas, solo caminos que todavía no se han pisado: se sacan ideas en bruto, sin juzgar. A veces la mejor solución nace de un juego rápido.
`;

const manchitaTips = [
  'Explorar ideas no significa casarse con ellas. Elige, mezcla, modifica. Esto aún es territorio libre.',
  'No subestimes una idea solo porque es simple. A veces lo más claro es lo más potente.',
  'No se trata de lo que te gusta hacer, sino de lo que mejor responde al problema desde el diseño gráfico.',
];

/**
 * The deck. A different hand is dealt on each attempt, per the script's
 * "entre 3 y 5 preguntas aleatorias".
 */
const challengeQuestions = [
  '¿Qué pasaría si tu proyecto fuera una app?',
  '¿Y si lo resolvieras solo con ilustración?',
  '¿Y si lo comunicaras a través de un motion graphic?',
  '¿Y si no pudieras usar texto en absoluto?',
  '¿Y si tuvieras que resolverlo con una sola pieza impresa?',
  '¿Y si el resultado tuviera que caber en la palma de una mano?',
  '¿Y si tu público no supiera leer?',
  '¿Y si solo pudieras usar dos colores?',
  '¿Y si la pieza tuviera que vivir en la calle, a la intemperie?',
  '¿Y si tuvieras que explicarlo sin imágenes, solo con tipografía?',
  '¿Y si el proyecto tuviera que ser construido por la propia comunidad?',
  '¿Y si durara solo un día y después desapareciera?',
];

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch15JournalSchema = z.object({
  challengeAnswers: z
    .string()
    .describe(
      'Preguntas reto que se le plantearon al estudiante y cómo respondió a cada una',
    ),
  threeIdeas: z
    .string()
    .describe(
      'Los tres enfoques distintos que el estudiante planteó para abordar su problema desde el diseño gráfico',
    ),
  favoriteIdea: z
    .string()
    .describe(
      'La idea que el estudiante eligió explorar, o la combinación que armó a partir de varias',
    ),
  manchitaOpinion: z
    .string()
    .describe(
      'Opinión de Manchita Explora sobre la idea elegida: si es viable, original, repetida o necesita más trabajo',
    ),
});

export function chapter15GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch15JournalSchema,
    15,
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
        `Acabas de sentarte con {nickname} en la fogata del claro del bosque, al
        caer la noche. Descríbele el lugar y saca delante de él la baraja
        desgastada.

        Recuérdale en una frase lo que ya tiene: tema, problema y objetivos. Y
        dile que ahora toca lo contrario del rigor: sacudir la mente, sacar
        ideas en bruto, sin juzgarlas. Aquí no hay respuestas correctas.

        Si su rol de explorador está registrado, ajústale el tono: al Analítico
        adviértele que suelte el control por un rato, al Creativo dile que este
        es su terreno, al Narrativo invítalo a pensar en historias.

        No lances todavía las preguntas reto.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: launchChallengeQuestions ──────────────────────────────────
  // Deals 3-5 cards at random and stores the hand for the journal.
  const launchChallengeQuestions = async (state: StateType) => {
    const howMany = 3 + Math.floor(Math.random() * 3);
    const drawn =
      state.challengeQuestions?.length > 0
        ? state.challengeQuestions
        : shuffleTake(challengeQuestions, howMany);
    const numbered = drawn.map((q, i) => `${i + 1}. ${q}`).join('\n');

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      new SystemMessage(`Cartas sacadas de la baraja:\n${numbered}`),
      [
        'system',
        `Lanza las preguntas reto tal como aparecen arriba, numeradas, como si
        fueras dando vuelta a las cartas una tras otra junto a la fogata.

        Pídele que responda a todas en un solo mensaje, con lo primero que se le
        ocurra. Insiste en que no se censure: aquí nada se evalúa como correcto
        o incorrecto.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response], challengeQuestions: drawn };
  };

  const validateChallengeAnswers = async (
    message: string,
    questionCount: number,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Al estudiante se le lanzaron {questionCount} preguntas reto del tipo
      "¿qué pasaría si...?" sobre su proyecto de diseño gráfico.

      Evalúa si se involucró con el ejercicio. Es válido si intentó responder a
      la mayoría de las preguntas, aunque sea con respuestas breves o
      disparatadas: el ejercicio es de creatividad, no de rigor.

      Es inválido si está vacío, si solo dice "no sé" a todo, o si ignoró el
      ejercicio por completo.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z
            .boolean()
            .describe('true si se involucró con la mayoría de las preguntas'),
          engaged: z
            .number()
            .describe('Cuántas preguntas respondió con algo sustantivo'),
        }),
      ),
    );
    return chain.invoke({ message, questionCount });
  };

  // ─── Node: getChallengeAnswers (interrupt) ───────────────────────────
  const getChallengeAnswers = async (state: StateType) => {
    const userMessage: string = interrupt('Respuestas a las preguntas reto');
    const result = await validateChallengeAnswers(
      userMessage,
      state.challengeQuestions?.length ?? 3,
    );
    if (result.isValid) {
      return new Command({
        goto: 'askThreeIdeas',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El viajero no entró en el juego. Sin regañarlo, insístele con ligereza
          en que aquí no se evalúa nada, comparte este consejo:
          "${manchitaTips[0]}", y pídele que le tire aunque sea una línea a cada
          carta.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'launchChallengeQuestions',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askThreeIdeas ─────────────────────────────────────────────
  const askThreeIdeas = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Pídele tres enfoques distintos para abordar su problema desde el diseño
        gráfico. Aclárale que no importa si parecen muy locos o muy simples.

        Lo único que exiges es que sean **de verdad distintos** entre sí: que
        cambien de medio, de público o de estrategia. Tres versiones de la misma
        idea no cuentan. Tampoco valen sus objetivos del capítulo anterior
        reescritos: aquí se piden soluciones, no metas.

        Si ya intentó y sus ideas no eran distintas, dile en qué se parecían.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateThreeIdeas = async (message: string, objectives: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía proponer tres enfoques distintos para abordar su
      problema desde el diseño gráfico.

      Sus objetivos del capítulo anterior: {objectives}
      Ideas propuestas: {message}

      Evalúa:
      - count: cuántas ideas distintas propuso.
      - materiallyDifferent: las ideas se diferencian en medio, público o
        estrategia. Tres variaciones de la misma propuesta es false.
      - designable: cada idea se puede imaginar como algo producible desde el
        diseño gráfico.
      - restatesObjectives: true si simplemente reescribió sus objetivos en
        lugar de proponer soluciones.

      isValid es true si count es 3 o más, materiallyDifferent y designable son
      true, y restatesObjectives es false.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          count: z.number(),
          materiallyDifferent: z.boolean(),
          designable: z.boolean(),
          restatesObjectives: z.boolean(),
          isValid: z.boolean(),
          ideas: z.string().nullable().describe('Las tres ideas, resumidas'),
          feedback: z
            .string()
            .describe('Qué falta o en qué se parecen; vacío si es válido'),
        }),
      ),
    );
    return chain.invoke({ message, objectives });
  };

  // ─── Node: getThreeIdeas (interrupt) ─────────────────────────────────
  const getThreeIdeas = async (state: StateType) => {
    const userMessage: string = interrupt('Tres ideas');
    const result = await validateThreeIdeas(
      userMessage,
      state.dossierFacts?.objetivosEspecificos || '(sin registro)',
    );
    if (result.isValid) {
      return new Command({
        goto: 'askFavoriteIdea',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Las ideas todavía no cumplen: "${result.feedback}".
          ${
            result.restatesObjectives
              ? 'Señálale con humor que eso que escribió son sus objetivos, no ideas: los objetivos dicen qué va a lograr, las ideas dicen cómo se vería. '
              : ''
          }${
            result.materiallyDifferent
              ? ''
              : 'Explícale que las tres se parecen demasiado y propónle un eje para separarlas: cambiar de medio, de público o de escala. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídele que lo intente
          otra vez.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askThreeIdeas',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askFavoriteIdea ───────────────────────────────────────────
  const askFavoriteIdea = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele que elija la idea que más le interesa explorar por ahora, con la
        opción de combinar elementos de las otras.

        Pídele una razón en una frase. Recuérdale que elegir aquí no lo casa con
        nada: todavía es territorio libre.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateFavoriteIdea = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía elegir una de sus tres ideas, o combinarlas, y dar una
      razón breve.

      Es válido si se puede identificar qué eligió, aunque la razón sea corta.
      Es inválido si no elige, si dice que todas por igual sin combinarlas, o si
      no responde.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          idea: z
            .string()
            .nullable()
            .describe('La idea elegida o la combinación armada'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getFavoriteIdea (interrupt) ───────────────────────────────
  const getFavoriteIdea = async (state: StateType) => {
    const userMessage: string = interrupt('Idea elegida');
    const result = await validateFavoriteIdea(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'manchitaOpinion',
        update: {
          messages: [new HumanMessage(userMessage)],
          favoriteIdea: result.idea ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `No quedó claro cuál idea eligió. Pídeselo otra vez, recordándole que
          puede combinar elementos de varias, y comparte este consejo:
          "${manchitaTips[0]}".`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askFavoriteIdea',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: manchitaOpinion ───────────────────────────────────────────
  // Required by the chapter's Bitácora, so it must be a real turn.
  const manchitaOpinion = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Da tu opinión sobre la idea que eligió el viajero. Sé directo y útil:

        1. ¿Es viable con lo que sabes de su contexto y sus recursos?
        2. ¿Es original o es un camino ya muy transitado en diseño gráfico?
        3. ¿Responde de verdad a su problemática, o se desvió?
        4. ¿Qué le falta trabajar antes de comprometerse con ella?

        Sé honesto también si la idea es floja: dilo con respeto y propón cómo
        fortalecerla. Esta opinión quedará en su bitácora.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Node: finishChapter ─────────────────────────────────────────────
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `La fogata se apaga. Cierra el capítulo:

        1. Recuerda las tres ideas que sacó y cuál eligió.
        2. Entrégale la insignia **Encendedor de Posibilidades** y sus Mofids.
        3. Anuncia la siguiente zona: el Refugio de Campo, donde bajará todo
           esto a tierra con tiempos, recursos y actividades concretas.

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
    .addNode('launchChallengeQuestions', launchChallengeQuestions)
    .addNode('getChallengeAnswers', getChallengeAnswers, {
      ends: ['askThreeIdeas', 'launchChallengeQuestions'],
    })
    .addNode('askThreeIdeas', askThreeIdeas)
    .addNode('getThreeIdeas', getThreeIdeas, {
      ends: ['askFavoriteIdea', 'askThreeIdeas'],
    })
    .addNode('askFavoriteIdea', askFavoriteIdea)
    .addNode('getFavoriteIdea', getFavoriteIdea, {
      ends: ['manchitaOpinion', 'askFavoriteIdea'],
    })
    .addNode('manchitaOpinion', manchitaOpinion)
    .addNode('finishChapter', finishChapter)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'launchChallengeQuestions')
    .addEdge('launchChallengeQuestions', 'getChallengeAnswers')
    .addEdge('askThreeIdeas', 'getThreeIdeas')
    .addEdge('askFavoriteIdea', 'getFavoriteIdea')
    .addEdge('manchitaOpinion', 'finishChapter')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
