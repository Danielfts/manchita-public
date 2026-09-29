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
Nombre del capítulo: Capítulo 8 de Thesina: Templo de APAnac

Objetivo: Enseñar y practicar la referenciación correcta de fuentes en estilo APA (7.ª edición), validando que el estudiante pueda sustentar sus argumentos de manera académica y evitar el plagio.

El lugar:
En medio de la selva alta, un antiguo templo cubierto de musgo y símbolos extraños: el Templo de APAnac. Las puertas solo se abren con claves precisas. Dentro hay pasadizos llenos de textos, nombres de autores y fechas grabadas en piedra, y un pequeño libro de códigos para descifrarlos.
Aquí no basta con saber: hay que saber de dónde. Cada afirmación debe estar respaldada, porque los guardianes de APAnac no admiten ideas sin fuente. Este es el lugar donde se aprende a dar crédito a quienes abrieron estos caminos antes.
`;

const manchitaTips = [
  'No basta con tener ideas: hay que demostrar que investigaste y sabes de dónde viene lo que afirmas.',
  'Aprender a citar es como aprender a caminar con respeto por quienes vinieron antes. Te da credibilidad.',
  'Nunca copies sin dar crédito. El plagio no es un error: es una falta grave.',
];

/** Inscriptions on the temple walls: classify each one. */
const sourceFragments = [
  {
    text: 'La identidad visual de una marca opera como un sistema de signos que el público aprende a reconocer con el tiempo.',
    answer: 'idea original',
    explanation:
      'No hay comillas, no hay autor citado y la afirmación se presenta como elaboración propia del texto.',
  },
  {
    text: 'Según Costa (2004), la marca gráfica condensa en un signo la totalidad de la experiencia de una organización.',
    answer: 'paráfrasis',
    explanation:
      'Se atribuye la idea a un autor con año, pero se expresa con palabras propias y sin comillas.',
  },
  {
    text: '"El diseño no es solo cómo se ve, es cómo funciona" (Jobs, 2003, p. 12).',
    answer: 'cita textual',
    explanation:
      'Va entre comillas, con autor, año y número de página: es una reproducción literal.',
  },
  {
    text: 'El 78% de los jóvenes reconoce marcas locales antes que internacionales.',
    answer: 'dato sin fuente',
    explanation:
      'Es una cifra concreta y verificable presentada sin ninguna referencia que la respalde.',
  },
  {
    text: 'Varios autores coinciden en que la tipografía condiciona la legibilidad en señalética urbana (Frutiger, 1981; Spiekermann, 2003).',
    answer: 'paráfrasis',
    explanation:
      'Resume ideas ajenas con palabras propias y las atribuye a varios autores entre paréntesis.',
  },
];

/** Locks to open: write the in-text citation and the full reference. */
const apaSources = [
  {
    kind: 'Libro',
    description:
      'Libro: "Diseñar para los ojos", de Joan Costa, publicado en 2003 por Grupo Editorial Design en Barcelona.',
    inText: '(Costa, 2003)',
    reference:
      'Costa, J. (2003). Diseñar para los ojos. Grupo Editorial Design.',
  },
  {
    kind: 'Artículo web',
    description:
      'Artículo en línea: "La tipografía como herramienta de inclusión", de Marcela Ruiz, publicado el 14 de marzo de 2021 en el sitio Foroalfa, disponible en https://foroalfa.org/articulos/tipografia-inclusion',
    inText: '(Ruiz, 2021)',
    reference:
      'Ruiz, M. (2021, 14 de marzo). La tipografía como herramienta de inclusión. Foroalfa. https://foroalfa.org/articulos/tipografia-inclusion',
  },
  {
    kind: 'Documento institucional',
    description:
      'Documento institucional: "Lineamientos de accesibilidad en comunicación pública", publicado en 2020 por el Ministerio de Cultura de Colombia.',
    inText: '(Ministerio de Cultura de Colombia, 2020)',
    reference:
      'Ministerio de Cultura de Colombia. (2020). Lineamientos de accesibilidad en comunicación pública.',
  },
];

/** Retries per citation before Manchita shows the answer and moves on. */
const MAX_CITATION_ATTEMPTS = 2;
/** Fully correct citations needed to pass the chapter. */
const MIN_CITATION_SUCCESSES = 1;

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch18JournalSchema = z.object({
  fragmentClassification: z
    .string()
    .describe(
      'Cómo le fue al estudiante clasificando los fragmentos entre idea original, paráfrasis, cita textual y dato sin fuente',
    ),
  apaExample: z
    .string()
    .describe(
      'Ejemplo real de cita dentro del texto y referencia completa en formato APA 7 que el estudiante usará en su proyecto',
    ),
  validatedSources: z
    .string()
    .describe(
      'Las fuentes que el estudiante propuso para su proyecto y la valoración de Manchita Explora sobre su validez académica, pertinencia temática y actualidad',
    ),
  sourceReflection: z
    .string()
    .describe(
      'Reflexión del estudiante sobre la importancia de validar fuentes y evitar el plagio en su propio trabajo',
    ),
});

export function chapter18GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch18JournalSchema,
    18,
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
        `Acabas de llegar con {nickname} al Templo de APAnac. Descríbele dónde
        están: la selva alta, el musgo, los símbolos tallados, las puertas que
        solo se abren con claves precisas, los pasadizos con nombres de autores
        grabados en piedra.

        Saca el pequeño libro de códigos y explícale que aquí se aprende a decir
        de dónde viene lo que se afirma. Anuncia que hay dos pruebas: primero
        leer las inscripciones del muro, después abrir las cerraduras.

        No empieces la prueba todavía.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: presentFragment ───────────────────────────────────────────
  // Loop 1 of 2. Teaching, not gating: the student always advances and hears
  // why each answer was right or wrong.
  const presentFragment = async (state: StateType) => {
    const index = state.fragmentIndex ?? 0;
    const fragment =
      sourceFragments[Math.min(index, sourceFragments.length - 1)];

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      new SystemMessage(
        `Inscripción ${index + 1} de ${sourceFragments.length}:\n"${fragment.text}"`,
      ),
      [
        'system',
        `Muéstrale la inscripción indicada arriba, textual, como grabada en el
        muro del templo.

        Pídele que la clasifique en una de estas cuatro categorías:
        - Una idea original
        - Una paráfrasis
        - Una cita textual
        - Un dato sin fuente

        Si es la primera inscripción, explica brevemente qué distingue a cada
        categoría. Si no, ve directo a la inscripción.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const gradeFragment = async (message: string, expected: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante clasificó un fragmento. La clasificación correcta es:
      "{expected}".

      Determina si su respuesta coincide con la correcta. Acepta variaciones de
      redacción ("es una cita", "textual", "la tercera"). Si no clasificó nada,
      marca answered como false.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          answered: z.boolean().describe('true si intentó clasificar'),
          correct: z.boolean().describe('true si acertó'),
        }),
      ),
    );
    return chain.invoke({ message, expected });
  };

  // ─── Node: getFragmentClassification (interrupt) ─────────────────────
  const getFragmentClassification = async (state: StateType) => {
    const index = state.fragmentIndex ?? 0;
    const fragment =
      sourceFragments[Math.min(index, sourceFragments.length - 1)];
    const userMessage: string = interrupt(`Clasificación ${index + 1}`);
    const result = await gradeFragment(userMessage, fragment.answer);

    const feedback = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La respuesta correcta era "${fragment.answer}". ${fragment.explanation}
          El estudiante ${result.correct ? 'acertó' : 'no acertó'}.

          Dile si acertó o no, y explícale por qué esa es la clasificación
          correcta, usando la explicación anterior con tus propias palabras.
          Sé breve: una o dos frases. No lo regañes, esto es entrenamiento.
          No anuncies todavía la siguiente inscripción.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );

    const nextIndex = index + 1;
    const score = (state.fragmentScore ?? 0) + (result.correct ? 1 : 0);
    return new Command({
      goto:
        nextIndex < sourceFragments.length
          ? 'presentFragment'
          : 'presentFirstCitation',
      update: {
        messages: [new HumanMessage(userMessage), feedback],
        fragmentIndex: nextIndex,
        fragmentScore: score,
      },
    });
  };

  // ─── Node: presentCitation ───────────────────────────────────────────
  // Loop 2 of 2. This one is graded: the chapter's real skill.
  const presentCitation = async (state: StateType) => {
    const index = state.citationIndex ?? 0;
    const source = apaSources[Math.min(index, apaSources.length - 1)];

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      new SystemMessage(
        `Cerradura ${index + 1} de ${apaSources.length} — ${source.kind}:\n${source.description}`,
      ),
      [
        'system',
        `Preséntale la cerradura indicada arriba como una puerta del templo con
        los datos de la fuente grabados.

        Pídele que escriba dos cosas en formato APA 7:
        1. La cita dentro del texto.
        2. La referencia completa.

        Si es la primera cerradura, recuérdale en una línea la diferencia entre
        ambas. Si el estudiante ya falló en este intento, no le des la respuesta:
        dale una pista sobre qué parte está mal.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const gradeCitation = async (
    message: string,
    inText: string,
    reference: string,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa un ejercicio de citación en APA 7.

      Cita dentro del texto correcta: {inText}
      Referencia completa correcta: {reference}
      Respuesta del estudiante: {message}

      Evalúa con criterio APA, no por coincidencia literal de caracteres:
      - inTextCorrect: la cita dentro del texto tiene el autor y el año en el
        formato adecuado. Diferencias de paréntesis o comas menores no la
        invalidan; un autor o un año equivocado sí.
      - referenceCorrect: la referencia tiene autor, año, título y fuente o
        editorial en el orden de APA 7, con el título en cursiva o marcado de
        algún modo si aplica. Falta de un elemento esencial la invalida.

      Devuelve además una pista breve sobre el error más importante.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          inTextCorrect: z.boolean(),
          referenceCorrect: z.boolean(),
          hint: z
            .string()
            .describe(
              'Pista breve sobre el error principal; vacío si todo bien',
            ),
        }),
      ),
    );
    return chain.invoke({ message, inText, reference });
  };

  // ─── Node: getCitationAttempt (interrupt) ────────────────────────────
  // Bounded retries per lock, so a student who cannot get one right is shown
  // the answer and moved along rather than trapped.
  const getCitationAttempt = async (state: StateType) => {
    const index = state.citationIndex ?? 0;
    const source = apaSources[Math.min(index, apaSources.length - 1)];
    const attempts = state.citationAttempts ?? 0;
    const userMessage: string = interrupt(`Cita APA ${index + 1}`);
    const result = await gradeCitation(
      userMessage,
      source.inText,
      source.reference,
    );
    const fullyCorrect = result.inTextCorrect && result.referenceCorrect;

    if (!fullyCorrect && attempts < MAX_CITATION_ATTEMPTS) {
      const hint = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          new HumanMessage(userMessage),
          new SystemMessage(
            `La respuesta no es correcta del todo. ${
              result.inTextCorrect
                ? 'La cita dentro del texto está bien; el problema está en la referencia completa.'
                : 'La cita dentro del texto todavía no está bien.'
            } Pista: "${result.hint}".

            Dale la pista sin revelar la respuesta y pídele que lo intente otra
            vez. La puerta sigue cerrada, pero no se ha trabado.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'presentCitation',
        update: {
          messages: [new HumanMessage(userMessage), hint],
          citationAttempts: attempts + 1,
        },
      });
    }

    const resolution = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          fullyCorrect
            ? `El estudiante acertó. Celebra que la puerta se abre y confirma en
               una línea por qué su respuesta es correcta.`
            : `Se agotaron los intentos de esta cerradura. Sin dramatizar,
               muéstrale la respuesta correcta completa:
               Cita dentro del texto: ${source.inText}
               Referencia: ${source.reference}
               Explícale en una o dos frases la diferencia con lo que escribió y
               dile que sigan con la siguiente.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );

    const nextIndex = index + 1;
    const successes = (state.citationSuccesses ?? 0) + (fullyCorrect ? 1 : 0);
    return new Command({
      goto: nextIndex < apaSources.length ? 'presentCitation' : 'askOwnSources',
      update: {
        messages: [new HumanMessage(userMessage), resolution],
        citationIndex: nextIndex,
        citationAttempts: 0,
        citationSuccesses: successes,
      },
    });
  };

  // ─── Node: askOwnSources ─────────────────────────────────────────────
  const askOwnSources = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Ahora sal del entrenamiento y ve a su proyecto real.

        Pídele que proponga **dos fuentes** que quiere usar en su trabajo de
        grado, con los datos suficientes para identificarlas (autor, año,
        título, dónde la encontró).

        Relaciónalo con su tema registrado: las fuentes tienen que hablar de lo
        que él está trabajando, no de diseño en general. Advierte que las vas a
        revisar por validez académica, pertinencia y actualidad.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateOwnSources = async (message: string, topic: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante propuso fuentes para su trabajo de grado en diseño gráfico.

      Tema del estudiante: {topic}
      Fuentes propuestas: {message}

      Evalúa:
      - count: cuántas fuentes identificables propuso.
      - academicallyValid: son fuentes citables (libros, artículos, documentos
        institucionales, tesis). Un post de redes sociales sin autor o una
        búsqueda genérica no lo son.
      - onTopic: se relacionan con el tema indicado. Si el tema dice
        "(sin registro)", marca true.
      - identifiable: dan datos suficientes para encontrarlas.

      isValid es true si count es 2 o más y las otras tres son true.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          count: z.number(),
          academicallyValid: z.boolean(),
          onTopic: z.boolean(),
          identifiable: z.boolean(),
          isValid: z.boolean(),
          assessment: z
            .string()
            .nullable()
            .describe('Valoración de las fuentes propuestas'),
          feedback: z.string().describe('Qué falta; vacío si es válido'),
        }),
      ),
    );
    return chain.invoke({ message, topic });
  };

  // ─── Node: getOwnSources (interrupt) ─────────────────────────────────
  const getOwnSources = async (state: StateType) => {
    const userMessage: string = interrupt('Fuentes propias');
    const result = await validateOwnSources(
      userMessage,
      state.dossierFacts?.tema || '(sin registro)',
    );
    if (result.isValid) {
      return new Command({
        goto: 'askPlagiarismReflection',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Las fuentes no pasan la revisión: "${result.feedback}".
          ${
            result.onTopic
              ? ''
              : 'Señálale que las fuentes hablan de diseño en general, no de su problema concreto. '
          }Comparte este consejo: "${manchitaTips[0]}" y pídele dos fuentes que
          sí sirvan.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askOwnSources',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askPlagiarismReflection ───────────────────────────────────
  const askPlagiarismReflection = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Valora sus fuentes: di cuál de las dos es más sólida y por qué, y qué
        le falta a la otra.

        Después pídele una reflexión breve, sobre su propia práctica y no sobre
        la definición de plagio: ¿en qué momentos de su trabajo corre el riesgo
        de usar algo sin dar crédito, y qué va a hacer para evitarlo?`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateReflection = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía reflexionar sobre su propia práctica frente al plagio
      y la validación de fuentes.

      Es válido si habla de su propio proceso: cuándo podría equivocarse, qué va
      a cuidar, cómo va a organizar sus referencias.

      Es inválido si solo repite una definición de plagio, si dice que nunca le
      pasaría sin más, o si está vacío.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          isOwnPractice: z
            .boolean()
            .describe('true si habla de su propio proceso y no en abstracto'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getPlagiarismReflection (interrupt) ───────────────────────
  const getPlagiarismReflection = async (state: StateType) => {
    const userMessage: string = interrupt('Reflexión sobre plagio');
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
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La reflexión se quedó en lo abstracto. Pídele que hable de su propio
          trabajo: en qué parte de SU proyecto corre el riesgo. Comparte este
          consejo: "${manchitaTips[2]}".`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askPlagiarismReflection',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: finishChapter ─────────────────────────────────────────────
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      new SystemMessage(
        `Resultado del entrenamiento: acertó ${state.fragmentScore ?? 0} de ` +
          `${sourceFragments.length} inscripciones y abrió ` +
          `${state.citationSuccesses ?? 0} de ${apaSources.length} cerraduras ` +
          `sin ayuda. Mínimo requerido de cerraduras: ${MIN_CITATION_SUCCESSES}.`,
      ),
      [
        'system',
        `Ya atravesaron el templo. Cierra el capítulo hablándole directamente:

        1. Dile cómo le fue, usando las cifras de arriba, sin solemnidad.
        2. Repite la cita y la referencia APA que usará en su propio proyecto,
           escritas correctamente, para que le queden en la bitácora.
        3. Recuerda cuáles fuentes validaron y qué le falta a cada una.
        4. Entrégale la insignia **Guardián de Saberes** y sus Mofids.
        5. Anuncia la siguiente zona: la Sala del Tiempo, en la cámara más
           profunda del templo, donde trazará su cronograma.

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
    // Each loop registers its node function twice: an entry name and a repeat
    // name, the same idiom ch9 and ch10 use.
    .addNode('presentFirstFragment', presentFragment)
    .addNode('presentFragment', presentFragment)
    .addNode('getFragmentClassification', getFragmentClassification, {
      ends: ['presentFragment', 'presentFirstCitation'],
    })
    .addNode('presentFirstCitation', presentCitation)
    .addNode('presentCitation', presentCitation)
    .addNode('getCitationAttempt', getCitationAttempt, {
      ends: ['presentCitation', 'askOwnSources'],
    })
    .addNode('askOwnSources', askOwnSources)
    .addNode('getOwnSources', getOwnSources, {
      ends: ['askPlagiarismReflection', 'askOwnSources'],
    })
    .addNode('askPlagiarismReflection', askPlagiarismReflection)
    .addNode('getPlagiarismReflection', getPlagiarismReflection, {
      ends: ['finishChapter', 'askPlagiarismReflection'],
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
    .addEdge('chapterIntro', 'presentFirstFragment')
    .addEdge('presentFirstFragment', 'getFragmentClassification')
    .addEdge('presentFragment', 'getFragmentClassification')
    .addEdge('presentFirstCitation', 'getCitationAttempt')
    .addEdge('presentCitation', 'getCitationAttempt')
    .addEdge('askOwnSources', 'getOwnSources')
    .addEdge('askPlagiarismReflection', 'getPlagiarismReflection')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
