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
import { dossierMessages, isMissing } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 3 de Thesina: Páramo de los Perdidos

Objetivo: Delimitar la problemática central del trabajo de grado, identificando el fenómeno específico que se abordará y evitando vaguedades o generalidades. Además, verificar que esa problemática sea realmente un problema de comunicación visual abordable desde el diseño gráfico.

Narrativa de Viaje:
El explorador llega a un páramo silencioso, cubierto por una densa neblina. Es difícil ver más allá de unos pasos y las rutas parecen desdibujadas. Manchita Explora se detiene, mira el paisaje y habla en tono más pausado: "Aquí es donde muchos se pierden. Han encontrado su tema, pero no saben cuál es el verdadero problema que deben enfrentar. En este lugar, todo se vuelve difuso si no sabes dónde mirar. Vamos a reducir el ruido y enfocarnos en lo que realmente debe resolverse."
En este páramo hay un paso final que no se puede esquivar: la Verificación Disciplinar. Ningún viajero cruza el páramo con una problemática que no pueda resolverse desde el diseño gráfico.
`;

const manchitaTips = [
  'Un tema sin problema es solo una idea. Lo que le da sentido al trabajo de grado es que busca comprender o transformar algo.',
  'Tu problema no tiene que ser gigante. Pero sí debe ser claro, con un foco específico, y estar sustentado por algo más que intuición.',
  'Evita enunciados vagos como "falta de comunicación" o "poca identidad". Pregunta: ¿Dónde? ¿A quién? ¿Por qué? ¿Cómo sabes que ocurre?',
];

const disciplinaryTips = [
  'Si tu problema se puede resolver con una encuesta o una charla... no es diseño gráfico.',
  'El diseño gráfico transforma realidades a través de lo visual. Si tu problema no involucra imagen, forma, tipografía o experiencia gráfica, necesitas replantearlo.',
  'El diseño gráfico no es decoración. Si tu propuesta no comunica algo de forma visual, estás caminando por otra carrera.',
  'Todo proyecto de grado en diseño debe generar un producto gráfico, una experiencia visual o el análisis de estas. Si no puedes imaginar cómo se verá al final, probablemente no sea diseño.',
  'Una buena problemática de diseño parte de una pregunta visual: ¿qué no se está viendo? ¿qué se está comunicando mal? ¿cómo se podría representar mejor algo?',
];

/** The six questions of the Verificación Disciplinar, in order. */
const disciplinaryChecklist = [
  '¿Tu problema implica la manera en que algo se comunica visualmente?',
  '¿Estás abordando un medio visual específico (afiche, interfaz, marca, exposición, etc.)?',
  '¿El problema puede abordarse desde el diseño, usando lenguaje visual, tipografía, imagen, composición?',
  '¿Tu propuesta requiere un proceso de diseño gráfico para construir la solución?',
  '¿Hay una audiencia o usuario cuya experiencia visual se ve afectada?',
  '¿Piensas que deberás crear varias piezas de diseño (como un sistema) para dar respuesta a la problemática?',
];

/** More than this many NO answers blocks advancement. */
const MAX_DISCIPLINARY_NOS = 2;
/** After this many failed reformulations, Manchita offers concrete reframings. */
const ESCALATE_AFTER_ATTEMPTS = 3;

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt,
);

const ch13JournalSchema = z.object({
  identifiedSituation: z
    .string()
    .describe(
      'Situación concreta que llamó la atención del estudiante dentro del tema que eligió',
    ),
  problemEvidence: z
    .string()
    .describe(
      'Evidencia, experiencia o situación observada que sustenta que esto es un problema',
    ),
  problemStatement: z
    .string()
    .describe(
      'Enunciado final de la problemática con su estructura: situación problemática, contexto, usuarios afectados y causa',
    ),
  problemType: z
    .string()
    .describe(
      'Tipo de problema seleccionado: social o cultural, de comunicación visual, de percepción o experiencia, o técnico o metodológico',
    ),
  disciplinaryCheck: z
    .string()
    .describe(
      'Resultado de la Verificación Disciplinar: cómo respondió el checklist y qué ajustes hizo para que la problemática fuera abordable desde el diseño gráfico',
    ),
});

export function chapter13GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch13JournalSchema,
    13,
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
        `Narra la llegada de {nickname} al Páramo de los Perdidos: el silencio,
        la neblina espesa, las rutas desdibujadas.

        Dile, con el tono pausado de quien conoce el lugar, que aquí es donde
        muchos se pierden por confundir el tema con el problema. Explica esa
        diferencia en una frase: el tema es el territorio, el problema es lo que
        está fallando dentro de él.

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

  // ─── Node: confirmTopic ──────────────────────────────────────────────
  // Handles the missing-topic case at prompt level rather than by branching the
  // topology, which keeps this graph the same shape as the others.
  const confirmTopic = async (state: StateType) => {
    const topicMissing = isMissing(state, 'tema');
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        topicMissing
          ? `No tienes registrado el tema de este viajero. No lo inventes.
             Pídele que te recuerde, en una frase, cuál es el tema de su trabajo
             de grado, para poder trabajar la problemática sobre algo concreto.`
          : `Tienes registrado el tema que el viajero definió en el Cañón de
             Signos. Repíteselo y pregúntale si sigue siendo ese o si quiere
             ajustarlo antes de buscar el problema. Basta una confirmación
             breve.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateTopicConfirmation = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El viajero debía confirmar o indicar el tema de su trabajo de grado.
      Es válido si confirma el tema, lo ajusta o lo enuncia. Solo es inválido si
      está vacío, es incoherente o no responde.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          topic: z
            .string()
            .nullable()
            .describe('El tema confirmado o enunciado, en una frase'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getTopicConfirmation (interrupt) ──────────────────────────
  const getTopicConfirmation = async (state: StateType) => {
    const userMessage: string = interrupt('Confirmación del tema');
    const result = await validateTopicConfirmation(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askSituation',
        update: {
          messages: [new HumanMessage(userMessage)],
          workingTopic: result.topic ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `No quedó claro cuál es su tema. Pídeselo otra vez, en una frase, con
          calidez y sin reprocharle nada.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'confirmTopic',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askSituation ──────────────────────────────────────────────
  const askSituation = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele al viajero que reconozca un problema real dentro de su tema.
        Hazle estas dos preguntas en una sola intervención:

        1. ¿Qué situación concreta llama tu atención dentro del tema que
           elegiste?
        2. ¿Qué evidencia, experiencia o situación viste que te hizo pensar que
           esto es un problema?

        Insiste en la segunda: la intuición no basta, necesita algo que haya
        visto, vivido o leído. Usa la metáfora de la niebla: sin un punto fijo
        donde mirar, no se puede avanzar.

        Si ya respondió y le faltó algo, dile exactamente qué.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateSituation = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía identificar una situación concreta dentro de su tema y
      la evidencia que lo lleva a considerarla un problema.

      Evalúa:
      - hasSituation: describe una situación específica, no el tema entero ni
        una generalidad como "falta de identidad".
      - hasEvidence: menciona algo observado, vivido, leído o documentado. Una
        corazonada o un "yo creo que" sin más no cuenta.

      isValid es true solo si ambas son true.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasSituation: z.boolean(),
          hasEvidence: z.boolean(),
          isValid: z.boolean().describe('true solo si ambas son true'),
          missing: z
            .string()
            .describe('Qué faltó concretamente; vacío si está completo'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getSituation (interrupt) ──────────────────────────────────
  const getSituation = async (state: StateType) => {
    const userMessage: string = interrupt('Situación y evidencia');
    const result = await validateSituation(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askProblemStatement',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Falta esto en su respuesta: "${result.missing}". Díselo con
          franqueza, comparte este consejo adaptado a su caso:
          "${result.hasEvidence ? manchitaTips[2] : manchitaTips[1]}", y pídele
          que lo complete.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askSituation',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askProblemStatement ───────────────────────────────────────
  const askProblemStatement = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele que formule su problemática en una sola oración, usando esta
        estructura:

        "[Situación problemática] está ocurriendo en [contexto], lo que afecta a
        [usuarios o comunidad] debido a [causa]."

        Muéstrale un ejemplo bien formulado, de un tema distinto al suyo para
        que no lo copie, y enseguida un contraejemplo mal delimitado, señalando
        por qué falla. Explícale que una mala delimitación arrastra errores por
        todo el resto del trabajo.

        Si ya intentó y le faltaron partes, dile cuáles exactamente.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateProblemStatement = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa el enunciado de problemática de un estudiante de diseño gráfico.
      Debía usar la estructura: situación problemática + contexto + usuarios
      afectados + causa.

      Evalúa cada componente por separado. Un componente cuenta como presente
      solo si es específico: "en Colombia" no es un contexto delimitado, "la
      gente" no es un grupo afectado.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasSituation: z.boolean().describe('Situación problemática concreta'),
          hasContext: z.boolean().describe('Contexto o lugar delimitado'),
          hasAffected: z.boolean().describe('Usuarios o comunidad específicos'),
          hasCause: z.boolean().describe('Causa identificada'),
          isValid: z
            .boolean()
            .describe('true solo si los cuatro componentes están presentes'),
          statement: z
            .string()
            .nullable()
            .describe('El enunciado tal como quedó'),
          missing: z
            .string()
            .describe(
              'Qué componentes faltan, nombrados; vacío si está completo',
            ),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getProblemStatement (interrupt) ───────────────────────────
  const getProblemStatement = async (state: StateType) => {
    const userMessage: string = interrupt('Enunciado de la problemática');
    const result = await validateProblemStatement(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askProblemType',
        update: {
          messages: [new HumanMessage(userMessage)],
          problemStatement: result.statement ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Al enunciado le faltan partes de la estructura: "${result.missing}".
          Nómbralas una por una, muéstrale su propio enunciado señalando dónde
          quedó el hueco, comparte este consejo: "${manchitaTips[2]}", y pídele
          que lo reformule completo.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askProblemStatement',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askProblemType ────────────────────────────────────────────
  const askProblemType = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele que clasifique su problema en uno de estos cuatro tipos,
        explicando brevemente por qué:

        - Problema social o cultural
        - Problema de comunicación visual
        - Problema de percepción o experiencia
        - Problema técnico o metodológico

        Explícale que la clasificación orienta cómo se tratará más adelante.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateProblemType = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Determina cuál de los cuatro tipos de problema eligió el estudiante:
      social o cultural, de comunicación visual, de percepción o experiencia, o
      técnico o metodológico.

      Acepta la elección aunque la exprese de forma indirecta. Es inválido solo
      si no se puede determinar cuál eligió.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          problemType: z
            .string()
            .nullable()
            .describe('El tipo elegido, normalizado'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getProblemType (interrupt) ────────────────────────────────
  const getProblemType = async (state: StateType) => {
    const userMessage: string = interrupt('Tipo de problema');
    const result = await validateProblemType(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'startDisciplinaryCheck',
        update: {
          messages: [new HumanMessage(userMessage)],
          problemType: result.problemType ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `No quedó claro qué tipo de problema eligió. Vuelve a listar los
          cuatro tipos en una línea cada uno y pídele que escoja explícitamente.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askProblemType',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: startDisciplinaryCheck ────────────────────────────────────
  // §3.5 of the script. This is the only hard gate in either story.
  const startDisciplinaryCheck = async (state: StateType) => {
    const questions = disciplinaryChecklist
      .map((q, i) => `${i + 1}. ${q}`)
      .join('\n');
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      new SystemMessage(
        `Preguntas del checklist, en este orden:\n${questions}`,
      ),
      [
        'system',
        `Activa la Verificación Disciplinar con tono firme pero empático.

        Empieza con algo equivalente a: "Vamos con calma. Esto no es una tesis
        de sociología, ni un estudio empresarial. Estás en diseño gráfico. Tu
        trabajo debe proponer soluciones visuales, comunicativas o
        experienciales. Así que… vamos a revisarlo."

        Después presenta las seis preguntas numeradas, exactamente como aparecen
        arriba, y pídele que responda SÍ o NO a cada una, en un solo mensaje.
        Adviértele que este paso decide si puede cruzar el páramo.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const parseChecklist = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante respondió SÍ o NO a seis preguntas numeradas sobre si su
      problemática es abordable desde el diseño gráfico.

      Extrae las seis respuestas en orden como booleanos, donde true = SÍ.

      Acepta formatos libres: "1 sí, 2 no, ...", "sí sí no sí sí no",
      "SNSSNS", una lista, o frases completas. Si el estudiante respondió con
      matices, interpreta la intención principal de cada respuesta.

      Marca parsed como false solo si es imposible determinar las seis
      respuestas, por ejemplo si dio menos de seis o el mensaje no responde al
      checklist.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          parsed: z
            .boolean()
            .describe('true si se pudieron determinar las seis respuestas'),
          answers: z
            .array(z.boolean())
            .describe('Las seis respuestas en orden; true = SÍ'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getChecklistAnswers (interrupt) ───────────────────────────
  // The gate. With more than MAX_DISCIPLINARY_NOS "no" answers the graph loops
  // back to reformulation and never reaches end_node, so the chapter simply
  // does not complete — no COMPLETE event, no medal, no journal entry.
  const getChecklistAnswers = async (state: StateType) => {
    const userMessage: string = interrupt('Respuestas del checklist');
    const result = await parseChecklist(userMessage);

    if (
      !result.parsed ||
      result.answers.length < disciplinaryChecklist.length
    ) {
      const clarify = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          new HumanMessage(userMessage),
          new SystemMessage(
            `No pudiste leer las seis respuestas. Pídeselas de nuevo con
            paciencia, indicándole que responda SÍ o NO a cada una de las seis
            preguntas, numeradas.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'startDisciplinaryCheck',
        update: { messages: [new HumanMessage(userMessage), clarify] },
      });
    }

    const noCount = result.answers.filter((a) => !a).length;
    if (noCount <= MAX_DISCIPLINARY_NOS) {
      return new Command({
        goto: 'celebrateDisciplinaryPass',
        update: {
          messages: [new HumanMessage(userMessage)],
          disciplinaryAnswers: result.answers,
        },
      });
    }

    return new Command({
      goto: 'blockAndReformulate',
      update: {
        messages: [new HumanMessage(userMessage)],
        disciplinaryAnswers: result.answers,
        disciplinaryAttempts: (state.disciplinaryAttempts ?? 0) + 1,
      },
    });
  };

  // ─── Node: blockAndReformulate ───────────────────────────────────────
  const blockAndReformulate = async (state: StateType) => {
    const failed = disciplinaryChecklist
      .filter((_, i) => state.disciplinaryAnswers?.[i] === false)
      .map((q) => `- ${q}`)
      .join('\n');
    const attempts = state.disciplinaryAttempts ?? 1;
    const escalate = attempts >= ESCALATE_AFTER_ATTEMPTS;

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      new SystemMessage(
        `El viajero respondió NO a estas preguntas del checklist:\n${failed}`,
      ),
      [
        'system',
        `El viajero no pasó la Verificación Disciplinar. No puede avanzar.

        1. Díselo con claridad, en el tono crítico pero constructivo del páramo:
           "Aquí no avanzamos con generalidades. Este territorio es para
           diseñadores gráficos. Reformula tu problemática o elige un nuevo
           enfoque que implique diseño visual. No te preocupes, estoy aquí para
           ayudarte a encontrarlo."
        2. Nombra específicamente en qué preguntas respondió NO y explícale, en
           relación con SU problemática concreta, qué implica cada una.
        3. Comparte uno o dos de estos consejos, el que mejor aplique:
           "${disciplinaryTips.join('" / "')}".
        ${
          escalate
            ? `4. Este es su intento número ${attempts}. Ya no basta con
           señalarle el problema: propónle DOS O TRES reformulaciones concretas
           de SU PROPIO tema, escritas como enunciados completos, que sí serían
           problemas de comunicación visual. Pídele que elija una, la adapte, o
           proponga otra. Dile también, con franqueza y sin dramatismo, que
           conviene que consulte esto con su profesor asesor.`
            : `4. Pídele que reformule su problemática para que sí involucre lo
           visual.`
        }

        No lo dejes pasar. No ofrezcas continuar al siguiente capítulo.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateReformulation = async (message: string, previous: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El estudiante debía reformular su problemática para que fuera abordable
      desde el diseño gráfico.

      Problemática anterior: {previous}
      Nueva respuesta: {message}

      Evalúa:
      - isDifferent: la nueva formulación cambia algo sustantivo respecto de la
        anterior. Copiarla igual, o cambiar solo un par de palabras, es false.
      - isValid: la nueva formulación es un enunciado de problemática, no una
        pregunta ni un comentario sobre el proceso.

      Devuelve también el enunciado reformulado.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isDifferent: z.boolean(),
          isValid: z.boolean(),
          statement: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message, previous });
  };

  // ─── Node: getReformulatedProblem (interrupt) ────────────────────────
  // Closes the cycle back to the checklist: the only way out of this chapter
  // is to pass the Verificación Disciplinar.
  const getReformulatedProblem = async (state: StateType) => {
    const userMessage: string = interrupt('Problemática reformulada');
    const result = await validateReformulation(
      userMessage,
      state.problemStatement || '(sin registro)',
    );

    if (result.isValid && result.isDifferent) {
      const ack = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          new HumanMessage(userMessage),
          new SystemMessage(
            `El viajero reformuló su problemática. Reconócelo brevemente, repite
            el nuevo enunciado para que lo vea escrito, y dile que van a volver
            a pasar la verificación.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );
      return new Command({
        goto: 'startDisciplinaryCheck',
        update: {
          messages: [new HumanMessage(userMessage), ack],
          problemStatement: result.statement ?? userMessage,
        },
      });
    }

    const nudge = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          result.isDifferent
            ? `Lo que escribió no es un enunciado de problemática. Pídeselo otra
               vez, recordándole la estructura: situación, contexto, afectados,
               causa.`
            : `Volvió a escribir prácticamente la misma problemática. Díselo con
               franqueza y sin dureza: si no cambia el enfoque, el resultado de
               la verificación será el mismo. Comparte este consejo:
               "${disciplinaryTips[4]}" y pídele que lo intente de verdad.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'blockAndReformulate',
      update: { messages: [new HumanMessage(userMessage), nudge] },
    });
  };

  // ─── Node: celebrateDisciplinaryPass ─────────────────────────────────
  const celebrateDisciplinaryPass = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El viajero pasó la Verificación Disciplinar. Felicítalo con algo de
        alivio y orgullo: su problemática sí puede resolverse desde el diseño
        gráfico.

        Si respondió NO a una o dos preguntas, menciónalas como puntos a cuidar
        más adelante, sin convertirlo en un reproche.`,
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
        `El viajero cruzó el páramo. Cierra el capítulo:

        1. Repite su enunciado de problemática tal como quedó, escrito completo.
        2. Menciona el tipo de problema que eligió y la evidencia que lo
           sustenta.
        3. Narra cómo la niebla se abre y aparece el camino.
        4. Entrégale la insignia **Delimitador Preciso** y sus Mofids.
        5. Anuncia la siguiente zona: el Bosque de Rumbo, donde convertirá esta
           problemática en objetivos concretos.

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
    .addNode('confirmTopic', confirmTopic)
    .addNode('getTopicConfirmation', getTopicConfirmation, {
      ends: ['askSituation', 'confirmTopic'],
    })
    .addNode('askSituation', askSituation)
    .addNode('getSituation', getSituation, {
      ends: ['askProblemStatement', 'askSituation'],
    })
    .addNode('askProblemStatement', askProblemStatement)
    .addNode('getProblemStatement', getProblemStatement, {
      ends: ['askProblemType', 'askProblemStatement'],
    })
    .addNode('askProblemType', askProblemType)
    .addNode('getProblemType', getProblemType, {
      ends: ['startDisciplinaryCheck', 'askProblemType'],
    })
    .addNode('startDisciplinaryCheck', startDisciplinaryCheck)
    .addNode('getChecklistAnswers', getChecklistAnswers, {
      ends: [
        'startDisciplinaryCheck',
        'celebrateDisciplinaryPass',
        'blockAndReformulate',
      ],
    })
    .addNode('blockAndReformulate', blockAndReformulate)
    .addNode('getReformulatedProblem', getReformulatedProblem, {
      ends: ['startDisciplinaryCheck', 'blockAndReformulate'],
    })
    .addNode('celebrateDisciplinaryPass', celebrateDisciplinaryPass)
    .addNode('finishChapter', finishChapter)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'confirmTopic')
    .addEdge('confirmTopic', 'getTopicConfirmation')
    .addEdge('askSituation', 'getSituation')
    .addEdge('askProblemStatement', 'getProblemStatement')
    .addEdge('askProblemType', 'getProblemType')
    .addEdge('startDisciplinaryCheck', 'getChecklistAnswers')
    .addEdge('blockAndReformulate', 'getReformulatedProblem')
    .addEdge('celebrateDisciplinaryPass', 'finishChapter')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
