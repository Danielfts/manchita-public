import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import {
  Command,
  END,
  interrupt,
  LangGraphRunnableConfig,
  START,
  StateGraph,
} from '@langchain/langgraph';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { z } from 'zod';
import { RESPONSE_NODE } from '../tags';
import { SystemMessagePrompt } from './system-prompt';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ch2JournalSchema = z.object({
  modalityChoice: z
    .string()
    .describe('Elección de modalidad de trabajo de grado'),
  choiceJustification: z
    .string()
    .describe('Justificación de la elección de modalidad'),
  doubtsAndStrengths: z
    .string()
    .nullable()
    .describe('Dudas y fortalezas expresadas por el usuario (opcional)'),
});

export function chapter2GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch2JournalSchema,
    2,
  );
  const MIN_JUSTIFICATION_WORDS = 100;

  const countWords = (value: string) => {
    return value
      .trim()
      .split(/\s+/)
      .filter((word) => word.length > 0).length;
  };
  const ChapterGoal = `
    Nombre del capítulo: Capítulo 2: Cruce de Senderos: Escoge tu modalidad de travesía

    Objetivo de este capítulo: Ayudar al estudiante a seleccionar la modalidad 
    de trabajo de grado que más se ajusta a sus intereses, habilidades y condiciones actuales,
    reconociendo los recursos necesarios y las implicaciones de cada elección.
    
    Narrativa de la trayectoria: El viajero / estudiante se encuentra en una intersección clave del camino. Frente a él se abren varios senderos que recorren distintos terrenos. Cada uno lleva hacia la frontera de la definición temática del Trabajo de Grado, pero los desafíos, ritmos y herramientas requeridas cambian dependiendo de la ruta que se elija. 

    El viajero / estudiante puede elegir trabajo de grado en Investigación, investigación-creación, diplomado, portafolio y pasantía. 

    En este punto de la expedición, debe tomar una decisión informada: ¿qué tipo de travesía emprenderá? ¿Una ruta más técnica y estructurada como la investigación aplicada? ¿Un recorrido creativo y proyectual como el diseño? ¿O quizás un camino de creación de portafolios? Esta elección marcará el tipo de equipo que deberá llevar en su mochila, el ritmo del viaje y los refugios a los que podrá acudir. 

    En este cruce, también tiene la oportunidad de revisar historias de otros caminantes que completaron con éxito su travesía y que dejaron talladas en las piedras para que el viajero encuentre inspiración en sus decisiones y resultados.  
    `;
  const chapterSystemMessage = new SystemMessage(
    SystemMessagePrompt + ChapterGoal,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, chapterSystemMessage);
  const greeting = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      chapterSystemMessage,
      [
        'system',
        'Saluda al usuario {nickname} y explicale el objetivo de esta etapa de la aventura',
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const askForFocusArea = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      chapterSystemMessage,
      ...state.messages,
      [
        'system',
        `No saludes nuevamente al usuario; ya fue saludado en este capítulo.
        Continúa de forma natural y directa.

        Pregúntale al usuario {nickname} cómo desea desarrollar su trabajo de grado. 
        Pregúntale también si desea escuchar una historia sobre otro estudiante
        que pueda ayudarle a tomar una decisión.
        
        Las únicas opciones son: Investigación, investigación-creación, 
        diplomado, portafolio y pasantía.
        
        Si el usuario expresa duda o confusión con respecto a que decisión debería tomar puedes darle alguno de los siguientes consejos:
        
        Consejo 1:
        “Recuerda que en la ruta del diseño no hay un solo camino recto: deberás iterar y adaptarte al terreno. Guarda energía para los ascensos de validación y los descensos de rediseño.” 

        Consejo 2:
        “Es común que debas ajustar tu idea inicial durante el semestre. Lo importante es no aferrarse a un plan que no se sostiene. Aprende a reformular sin perder la intención principal de tu proyecto.” 
        `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateFocusArea = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un analista que clasifica el área de enfoque de un estudiante del programa de Diseño Gráfico 
      a partir de un mensaje en lenguaje natural.

      Tu tarea es inferir **el área de enfoque elegida** por el estudiante, 
      aunque no mencione el nombre exacto de la opción. 
      Usa el contexto, sinónimos o expresiones equivalentes para decidir.

      Los únicos valores posibles son:
      - investigacion
      - investigacion-creacion
      - diplomado
      - portafolio
      - pasantia

      Instrucciones importantes:
      - Devuelve solo uno de los valores anteriores.
      - Si no puedes determinar con confianza cuál aplica, si el usuario expresa no estar seguro de su decisión, o si el mensaje es un balbuceo, usa el literal \`null\` (sin comillas).
      - Extrae el valor de forma semántica

      Mensaje del usuario "{message}"
      `);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          area: z
            .enum([
              'investigacion',
              'investigacion-creacion',
              'diplomado',
              'portafolio',
              'pasantia',
            ])
            .nullable()
            .describe(
              'El área de enfoque del diseño escogida por el usuario o el valor null',
            ),
        }),
      ),
    );
    const response = await chain.invoke({ message });
    const focusArea = response.area;
    return focusArea;
  };

  const shouldTellAStory = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`Determina si el usuario
      quiere escuchar una historia sobre otro estudiante.
      Mensaje del usuario: {message}`);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          tellStory: z.boolean()
            .describe(`Verdadero si el usuario quiere escuchar
          una historia. Falso de lo contrario o si no es claro.`),
        }),
      ),
    );

    const response = await chain.invoke({ message });
    return response.tellStory;
  };

  const getFocusAreaOrTellStory = async (state: StateType) => {
    const userResponse: string = interrupt(
      'Get focus area from user or tell a story',
    );
    const humanMessage = new HumanMessage(userResponse);
    const tellStory = await shouldTellAStory(userResponse);
    if (tellStory)
      return new Command({
        goto: 'tellAStory',
        update: { messages: [humanMessage] },
      });
    const focusArea = await validateFocusArea(userResponse);
    const goto = focusArea === null ? 'askForFocusArea' : 'askForJustification';
    console.debug('Focus area selected: ' + focusArea);
    return new Command({
      goto,
      update: { messages: [humanMessage], ...(focusArea ? { focusArea } : {}) },
    });
  };

  const tellAStory = async (state: StateType) => {
    const lastHumanMsg = state.messages.at(-1) as HumanMessage;
    const lastAiMsg = state.messages.at(-2) as AIMessage;
    const prompt = ChatPromptTemplate.fromMessages([
      chapterSystemMessage,
      lastAiMsg,
      lastHumanMsg,
      [
        'system',
        `Cuéntele al usuario {nickname} una de las siguientes historias que le pueden ayudar
        a escojer la modalidad de su trabajo de grado. Escoje la historia de forma
        aleatoria: 

        1. Martín y la Travesía de Investigación Aplicada 
        “Martín tenía una mirada meticulosa, siempre anotaba todo en su libreta. Eligió el sendero de la investigación aplicada. Su tema: cómo afecta la identidad visual de marcas locales en la percepción de productos alimenticios. 

        Fue un viaje con mucho trabajo de campo: entrevistas, análisis de piezas gráficas, cuestionarios. En una parte del recorrido, sus hipótesis se nublaron y casi se pierde. Pero supo hacer una pausa, ajustar su brújula metodológica y redefinir sus variables. 

        Lo admirable de Martín fue su rigor: no dejaba pasar una piedra sin observarla bien. Al final, su informe fue claro, con datos valiosos para emprendedores locales. Aprendió que investigar es dudar, corregir y volver a observar el terreno.” 

        2. Camila y la Ruta Creativa 
        “Camila llegó al campamento con un cuaderno lleno de dibujos y poemas. Quería hacer una obra transmedia sobre la memoria barrial usando ilustración, collage y animación. Eligió la ruta de investigación-creación, y aunque el camino era menos señalizado, ella trazó su propio sendero. 

        Su reto fue defender la propuesta ante quienes pedían claridad en metodología. Para eso, construyó un marco conceptual que explicaba el sentido poético de su obra y cómo esta se vinculaba con procesos de resistencia cultural. 

        Cuando llegó al final del trayecto, su proyecto era una instalación interactiva que fue expuesta en una casa cultural. Su mayor aprendizaje fue que la intuición también necesita estructura para comunicar con fuerza.” 

        3. Luna y el Sendero del Diplomado 
        “A Luna la conocí al pie de un sendero muy prometedor: el camino del diplomado profesionalizante. No tenía un tema fijo en mente, pero sí un fuerte deseo de especializarse en diseño web. 

        Eligió esa modalidad porque quería fortalecer su perfil profesional y tenía poco tiempo disponible por un trabajo de medio tiempo. Su mochila no iba llena de preguntas de investigación, sino de ganas de aprender, herramientas técnicas y disposición para vincular su formación con el mundo laboral. 

        Durante su travesía, atravesó talleres intensos, trabajó en un portafolio profesional con apoyo docente y realizó una práctica breve en una agencia de diseño. El reto fue organizar su tiempo y conectar cada actividad con una reflexión crítica. 

        Al llegar a su cima, Luna tenía una carpeta profesional sólida, un informe reflexivo sobre su proceso y una invitación para continuar colaborando con la agencia donde practicó. Aprendió que a veces el camino más directo no es el más fácil, pero sí el más adecuado para su momento de vida.”  
        `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        nickname: state.userNickname || state.username,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const askForJustification = async (state: StateType) => {
    const feedbackContext = state.justificationRejectionReason
      ? `Retroalimentación del intento anterior: ${state.justificationRejectionReason}

        Continúa desde tus ideas previas: tomaré en cuenta todo lo que ya has dicho en intentos anteriores.`
      : `Puedes construir tu respuesta en varios intentos. Tomaré en cuenta la suma de tus respuestas para evaluar tu justificación.`;
    const prompt = ChatPromptTemplate.fromMessages([
      chapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario {nickname} ha elegido la modalidad de trabajo de grado: {focusArea}.

        Ahora pídele que justifique su elección. Pregúntale por qué eligió esa modalidad
        y cómo se relaciona con sus intereses, habilidades, tiempo disponible y condiciones actuales.

        Recuérdale que esta es una parte importante de la Bitácora del Explorador:
        debe registrar su elección, las razones detrás de ella, sus dudas y las fortalezas
        que lo llevaron a tomar esa decisión.

        Indícale de forma explícita que debe alcanzar un mínimo de 100 palabras
        en su justificación (pueden ser acumuladas entre uno o varios intentos).

        Si el usuario ya intentó justificar pero su respuesta fue vaga o insuficiente,
        guíalo con preguntas más específicas para que profundice en su argumentación.
        Sé empático pero retador — no aceptes respuestas superficiales.

        {feedbackContext}`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        nickname: state.userNickname || state.username,
        focusArea: state.focusArea,
        feedbackContext,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateJustification = async (
    focusArea: string,
    justification: string,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador académico del programa de Diseño Gráfico.

      El estudiante eligió la modalidad de trabajo de grado: "{focusArea}".
      Su justificación es: "{justification}"

      Evalúa si la justificación es coherente y está centrada en la modalidad elegida.
      Una buena justificación debe:
      - Explicar por qué la modalidad elegida se ajusta a sus intereses o motivaciones.
      - Mencionar al menos una habilidad, recurso o condición personal que respalde la elección.
      - Mostrar reflexión genuina (no ser una respuesta genérica o de una sola línea).

      Reglas:
      - No evalúes longitud: ignora si el texto es corto o largo.
      - Marca "coherent = false" solo si la justificación es vaga, contradictoria,
        o está fuera de tema respecto a la modalidad elegida.
      - Si coherent = false, entrega una razón breve y concreta en rechazo.
      - Si coherent = true, rechazo debe ser null.
    `);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          coherent: z
            .boolean()
            .describe(
              'Verdadero si la justificación es coherente y está en tema. Falso si es vaga, contradictoria u off-topic.',
            ),
          rejectionReason: z
            .string()
            .nullable()
            .describe(
              'Razón breve del rechazo cuando coherent es false. Debe ser null cuando coherent es true.',
            ),
        }),
      ),
    );
    const response = await chain.invoke({ focusArea, justification });
    return {
      coherent: response.coherent,
      rejectionReason: response.coherent
        ? null
        : (response.rejectionReason ??
          'La justificación no fue suficientemente coherente o se desvió del tema.'),
    };
  };

  const getJustification = async (state: StateType) => {
    const userResponse: string = interrupt('Get justification from user');
    const humanMessage = new HumanMessage(userResponse);
    const aggregatedJustification = [state.justificationAggregate, userResponse]
      .map((part) => (part ?? '').trim())
      .filter((part) => part.length > 0)
      .join('\n');
    const wordCount = countWords(aggregatedJustification);

    let coherent = false;
    let rejectionReason: string | null = null;

    if (wordCount < MIN_JUSTIFICATION_WORDS) {
      rejectionReason = `Llevas ${wordCount} de ${MIN_JUSTIFICATION_WORDS} palabras acumuladas. Continúa justificando por qué esta modalidad se ajusta a tu perfil.`;
    } else {
      const semanticValidation = await validateJustification(
        state.focusArea,
        aggregatedJustification,
      );
      coherent = semanticValidation.coherent;
      rejectionReason = semanticValidation.rejectionReason;
    }

    const goto = coherent ? 'congratulateUser' : 'askForJustification';
    const attemptCount = (state.justificationAttemptCount ?? 0) + 1;
    console.debug(
      `Justification words: ${wordCount}, attempt: ${attemptCount}, coherent: ${coherent}`,
    );
    console.debug('Justification coherent: ' + coherent);
    return new Command({
      goto,
      update: {
        messages: [humanMessage],
        justificationAggregate: aggregatedJustification,
        justificationAttemptCount: attemptCount,
        justificationRejectionReason: rejectionReason,
      },
    });
  };

  const congratulateUser = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      chapterSystemMessage,
      ...state.messages,
      [
        'system',
        `¡El usuario {nickname} ha completado exitosamente esta etapa de la aventura!

        Ha elegido la modalidad de trabajo de grado: {focusArea}.
        Y ha proporcionado una justificación coherente y reflexiva.

        Felicítalo calurosamente por su capacidad de tomar una decisión informada.
        Resúmele brevemente:
        - La modalidad que eligió y por qué es una buena ruta para su perfil.
        - Los puntos clave de su justificación que demuestran madurez en su decisión.

        Anímalo a continuar con confianza hacia el siguiente capítulo de su travesía.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        nickname: state.userNickname || state.username,
        focusArea: state.focusArea,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const end_node = async (
    state: StateType,
    config: LangGraphRunnableConfig,
  ) => {
    config.writer!({ chapter_complete: true, journalData: state.journalData });
    return;
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('greeting', greeting)
    .addNode('askForFocusArea', askForFocusArea)
    .addNode('tellAStory', tellAStory)
    .addNode('getFocusArea', getFocusAreaOrTellStory, {
      ends: ['askForFocusArea', 'tellAStory', 'askForJustification'],
    })
    .addNode('askForJustification', askForJustification)
    .addNode('getJustification', getJustification, {
      ends: ['askForJustification', 'congratulateUser'],
    })
    .addNode('congratulateUser', congratulateUser)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'greeting')
    .addEdge('greeting', 'askForFocusArea')
    .addEdge('askForFocusArea', 'getFocusArea')
    .addEdge('tellAStory', 'askForFocusArea')
    .addEdge('askForJustification', 'getJustification')
    .addEdge('congratulateUser', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);
  return graphBuilder.compile({ checkpointer });
}
