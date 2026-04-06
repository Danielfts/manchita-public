import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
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
import { StateAnnotation, StateType } from './graph-state';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { SystemMessagePrompt } from './system-prompt';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { RESPONSE_NODE } from '../tags';
import { pickRandom } from '../utils';
import { z } from 'zod';
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 3: Clima Cambiante: El arte de adaptarse 

Actitud: Guía empático y realista. Valora la capacidad de pensar bajo presión y la responsabilidad de tomar decisiones. 

Objetivo: Fortalecer la capacidad de los estudiantes para
enfrentar cambios inesperados en su proceso de trabajo de grado, como ajustes de
tiempo, cambios en el enfoque o dificultades externas. Promueve la resiliencia y
la toma de decisiones informadas ante la incertidumbre sin perder el rumbo hacia
el objetivo académico. 

Narrativa de Viaje: Durante la marcha por un bosque denso, el explorador se
enfrenta a condiciones cambiantes: una neblina inesperada, una lluvia 
persistente o el derrumbe parcial de un sendero. El plan original queda 
afectado, y ahora debe tomar decisiones rápidas pero pensadas para continuar avanzando. 

Estas situaciones no implican un fracaso, sino una oportunidad para demostrar
autonomía y capacidad de reacción. Cada ajuste lo acerca a la frontera de un 
nuevo territorio, un espacio que representa el paso hacia etapas más complejas 
del proyecto y del propio proceso de formación. `;

const setbacks = [
  'Una espesa niebla cubre tu sendero. Te das cuenta de que tu tema es demasiado amplio y estás perdiendo claridad. Debes detenerte, replantear tus objetivos y decidir si es mejor reducir el enfoque o buscar una guía específica que te aclare el panorama.',
  'El puente hacia la comunidad que pensabas trabajar se ha derrumbado: ya no están disponibles o no puedes acceder a ellos. Debes buscar otra población objetivo, cambiar el enfoque o plantear una estrategia de observación alternativa.',
  'Una tormenta retrasó tu camino y ahora tienes menos tiempo del planeado para avanzar. Debes reorganizar tu cronograma, priorizar tareas esenciales o simplificar la propuesta inicial sin sacrificar la calidad del proyecto.',
  'Has llegado a una altitud inesperada: las expectativas del tutor o del jurado han subido considerablemente. Tu propuesta necesita mayor profundidad conceptual o teórica. ¿Cómo vas a escalar este nuevo tramo?',
  'Un camino que habías trazado para tu marco teórico se encuentra intransitable: no hay suficiente bibliografía o los referentes que pensabas usar no son adecuados. Debes replantear tu base conceptual y buscar nuevas fuentes o enfoques.',
  'Si estás trabajando en equipo o con asesoría colaborativa, uno de los integrantes ha tomado otro camino o ha abandonado la travesía. ¿Cómo reorganizas tu proceso? ¿Debes continuar solo o reformular el alcance?',
  'Tus provisiones se reducen: tienes menos tiempo del esperado para trabajar en el semestre.',
];

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch3JournalSchema = z.object({
  setback: z
    .string()
    .describe(
      'Contingencia ocurrida (seleccionada aleatoriamente por el sistema)',
    ),
  adaptationStrategy: z
    .string()
    .describe('Estrategia de adaptación del estudiante'),
});

export function chapter3GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch3JournalSchema,
    3,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  const chapterIntro = async (state: StateType) => {
    const nickname = state.userNickname || state.username;
    const chain = llm;
    const responses: BaseMessage[] = [];
    responses.push(
      await chain.invoke(
        [
          ChapterSystemMessage,
          new SystemMessage(
            `Llevas horas caminando con el usuario ${nickname}. Descríbele el lugar en
          el que se encuentran caminando. El clima aún no ha cambiado, pero le adviertes
          al usuario que esté atento a posibles cambios extraños. Pregúntale al final
          si se siente listo para continuar.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      ),
    );
    return { messages: responses };
  };

  const waitForUser = async (state: StateType) => {
    const messages = state.messages;
    const lastHumanMessage = messages.at(-1)!;
    const firstAiMessage = messages
      .filter((i) => i instanceof AIMessageChunk || i instanceof AIMessage)
      .at(0)!;
    const chain = llm;
    const response = await chain.invoke(
      [
        ChapterSystemMessage,
        firstAiMessage,
        lastHumanMessage,
        new SystemMessage(`Tranquiliza al usuario y dile que lo esperaras hasta 
        que esté listo`),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateIsReady = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Determina si el usuario está listo para continuar en base a su mensaje.
      Mensaje del usuario: {message}
      `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isReady: z.boolean()
            .describe(`true si el usuario expresa estar listo para continuar. 
              false de lo contrario o si no es claro.`),
        }),
      ),
    );
    return (await chain.invoke({ message })).isReady;
  };

  const getUserIsReady = async (state: StateType) => {
    const userMsg = interrupt('Wait for user to be ready');
    const isReady = await validateIsReady(userMsg);
    const goto = isReady ? 'announceSetback' : 'waitForUser';
    return new Command({
      goto,
      update: { messages: [new HumanMessage(userMsg)] },
    });
  };

  const announceSetback = async (state: StateType) => {
    const randomSetback = pickRandom(setbacks)!;
    const chain = llm;
    const response = await chain.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new SystemMessage(
          `De repente ocurre lo temido. Debes explicarle el contratiempo al 
        usuario: ${randomSetback}. Aún no incentives al usuario a reflexionar sobre una posible solución ni le preguntes que deberían hacer. Limitate exclusivamente a describir el contratiempo`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return {
      messages: [response],
      setback: randomSetback,
      strategyAggregate: '',
    };
  };

  const askUserForStrategy = async (state: StateType) => {
    const chain = llm;
    const response = await chain.invoke(
      [
        ...state.messages,
        new SystemMessage(`Pídele al usuario que reflexione sobre una posible 
        estrategia que pueda usar para superar este contratiempo. También 
        pregúntale si le gustaría recibir un consejo desde tu experiencia como 
        explorador`),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateStrategy = async (setback: string, userMsg: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`  
      Eres un evaluador que determina la calidad de la respuesta de un usuario
      frente a la siguiente tarea que se le ha puesto: El usuario se ha encontrado
      con un fuerte contratiempo durante el desarrollo de su proyecto de grado 
      de diseño gráfico. Tu tarea es evaluar la respuesta no por “acierto” o “error”,
      sino por su coherencia, creatividad y lógica frente al contexto propuesto.
      Retorna el valor true si consideras que la respuesta del usuario es 
      satisfactoria. Retorna false de lo contrario.

      Reglas de salida:
      - Si satisfactory = false, incluye en rejectionReason una razón breve y concreta.
      - Si satisfactory = true, rejectionReason debe ser null.

      Contratiempo que se le ha presentado al usuario: {setback}

      Respuesta acumulada del usuario: {userMsg}
      `);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(`true si la estrategia
          del usuario es satisfactoria. false de lo contrario.`),
          rejectionReason: z
            .string()
            .nullable()
            .describe(
              `Razón breve del rechazo cuando satisfactory es false. Null cuando satisfactory es true.`,
            ),
        }),
      ),
    );
    const response = await chain.invoke({ setback, userMsg });
    console.debug('Strategy validator output:', response);
    return response;
  };

  const shouldGiveAdvice = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`Determina si el usuario
      está pidiendo explícitamente recibir un consejo.
      Mensaje del usuario: {message}`);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          giveAdvice: z.boolean().describe(
            `Verdadero si el usuario quiere recibir un consejo. 
              Falso de lo contrario o si no es claro.`,
          ),
        }),
      ),
    );

    const response = await chain.invoke({ message });
    return response.giveAdvice;
  };

  const giveAdvice = async (state: StateType) => {
    const advices = [
      'Un buen aliado —que ya conoce los senderos, los atajos y los riesgos del terreno— puede ayudarte a ver lo que no está escrito en ningún manual. Escúchalo. Su experiencia puede ser la diferencia entre definir con claridad o perderte en una ruta equivocada.',
      'No puedes resolverlo todo. Organiza tus ideas y delimita bien el enfoque del proyecto. La claridad conceptual te permitirá identificar con precisión qué investigar, qué diseñar y qué dejar fuera.',
    ];
    const lastHumanMsg = state.messages.at(-1);
    if (!(lastHumanMsg instanceof HumanMessage)) {
      throw new Error('Invalid state');
    }
    const chain = llm;
    const response = await chain.invoke(
      [
        ChapterSystemMessage,
        lastHumanMsg,
        new SystemMessage(
          `Dale un consejo al estudiante. Inspirate en los siguientes posibles consejos:
        ${advices.join('\n')}`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const getUserStrategyOrGiveAdvice = async (state: StateType) => {
    const userMessage: string = interrupt(
      "Get the user's pivot strategy or give advice",
    );
    const newMessages = [new HumanMessage(userMessage)];
    const giveAdvice = await shouldGiveAdvice(userMessage);
    if (giveAdvice) {
      return new Command({
        goto: 'giveAdvice',
        update: { messages: newMessages },
      });
    }
    const aggregate = [state.strategyAggregate, userMessage]
      .map((part) => (part ?? '').trim())
      .filter((part) => part.length > 0)
      .join('\n');
    const validation = await validateStrategy(state.setback, aggregate);
    const satisfactory = validation.satisfactory;
    console.debug('Strategy validator decision:', {
      satisfactory,
      rejectionReason: validation.rejectionReason,
    });
    const goto = satisfactory ? 'congratulateUser' : 'giveFeedback';

    return new Command({
      goto,
      update: { messages: newMessages, strategyAggregate: aggregate },
    });
  };

  const giveFeedback = async (state: StateType) => {
    const response = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new SystemMessage(
          `La estrategia que el usuario ha planteado para superar el contratiempo NO se considera satisfactoria.

          Evalúa su respuesta de forma cualitativa en tres dimensiones:
          1. **Coherencia:** ¿La estrategia tiene sentido frente al contratiempo presentado?
          2. **Creatividad:** ¿Propone una solución original o se limita a lo obvio?
          3. **Lógica frente al contexto:** ¿Considera las limitaciones y recursos disponibles en el contexto de un trabajo de grado de Diseño Gráfico?

          Explícale con empatía pero con honestidad en cuáles de estas dimensiones su respuesta fue débil y por qué.
          Dale orientación concreta sobre cómo podría mejorar su planteamiento.

          Si lo consideras pertinente, puedes inspirarte en alguno de estos consejos para guiarlo:
          - "Un buen aliado —que ya conoce los senderos, los atajos y los riesgos del terreno— puede ayudarte a ver lo que no está escrito en ningún manual. Escúchalo. Su experiencia puede ser la diferencia entre definir con claridad o perderte en una ruta equivocada."
          - "No puedes resolverlo todo. Organiza tus ideas y delimita bien el enfoque del proyecto. La claridad conceptual te permitirá identificar con precisión qué investigar, qué diseñar y qué dejar fuera."

          Anímalo a intentarlo de nuevo.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const congratulateUser = async (state: StateType) => {
    const response = await llm.invoke(
      [
        ...state.messages,
        new SystemMessage(
          `La estrategia que el usuario ha planteado para superar el contratiempo se considera satisfactoria.

          Felicítalo calurosamente por su capacidad de adaptación y explícale cómo esta habilidad
          es crucial en su proceso académico y profesional.

          Infórmale que ha ganado la insignia **🥾 Caminante Estratégico**
          como recompensa por completar este capítulo.

          Anímalo a seguir adelante con confianza hacia el siguiente capítulo de su travesía.`,
        ),
      ],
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
    .addNode('chapterIntro', chapterIntro)
    .addNode('getUserIsReady', getUserIsReady, {
      ends: ['waitForUser', 'announceSetback'],
    })
    .addNode('waitForUser', waitForUser)
    .addNode('announceSetback', announceSetback)
    .addNode('askUserForStrategy', askUserForStrategy)
    .addNode('getUserStrategy', getUserStrategyOrGiveAdvice, {
      ends: ['giveFeedback', 'congratulateUser', 'giveAdvice'],
    })
    .addNode('giveFeedback', giveFeedback)
    .addNode('congratulateUser', congratulateUser)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addNode('giveAdvice', giveAdvice)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'getUserIsReady')
    .addEdge('waitForUser', 'getUserIsReady')
    .addEdge('announceSetback', 'askUserForStrategy')
    .addEdge('askUserForStrategy', 'getUserStrategy')
    .addEdge('giveFeedback', 'askUserForStrategy')
    .addEdge('giveAdvice', 'askUserForStrategy')
    .addEdge('congratulateUser', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);
  return graphBuilder.compile({ checkpointer });
}
