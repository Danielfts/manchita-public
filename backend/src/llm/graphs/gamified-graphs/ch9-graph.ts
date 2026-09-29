import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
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
import { StateAnnotation, StateType } from './graph-state';
import { SystemMessagePrompt } from './system-prompt';
import { pickRandom } from '../utils';
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 9: Ensayo De Travesía

Insignia requerida: 🔑 Llaves de la ciudad.

Objetivo: Permitir que el estudiante ponga a prueba su enfoque metodológico en un escenario simulado, enfrentando obstáculos hipotéticos que podrían surgir en la ejecución real. El propósito es fortalecer la claridad, aplicabilidad y flexibilidad de su estrategia de trabajo.

Narrativa de Viaje: Antes de cruzar la frontera del nuevo territorio, el explorador entra en una zona de entrenamiento de alta montaña, un terreno controlado donde podrá probar sus herramientas, brújula, provisiones y estrategias.

Esta etapa es un ensayo general, donde se recrean condiciones similares a las que enfrentará en su trabajo de grado real. Allí, se encontrará con personajes que simulan usuarios, asesores, obstáculos técnicos y dilemas éticos. El objetivo no es ejecutar el proyecto, sino verificar si está bien planteado y si sus herramientas son funcionales.
`;

const manchitaTips = [
  'Llegado este punto, debes poder explicar tu TG con claridad en 3 minutos. Si no puedes hacerlo aún, es señal de que hay partes poco definidas. Practica tu defensa y prepárate para responder con seguridad.',
  'Cruzar esta frontera no es el final del viaje… es solo el inicio de una travesía más compleja. Pero ahora sí: ya estás listo para avanzar sin perderte.',
  'Un buen proyecto debe resistir el cuestionamiento. Si tu metodología se tambalea ante las primeras preguntas, necesita más cimientos.',
];

// Three simulation scenarios for methodology testing
const simulationScenarios = [
  {
    title: 'El Usuario Imprevisto',
    description:
      'Durante tu investigación, un usuario plantea una necesidad completamente no contemplada en tu proyecto inicial. Esta nueva perspectiva podría cambiar el enfoque de tu trabajo.',
    challenge:
      '¿Cómo ajustarías tu metodología para incorporar esta nueva información? ¿Qué principios usarías para decidir si vale la pena reorientar el proyecto?',
    focus: 'adaptability',
  },
  {
    title: 'La Herramienta Fallida',
    description:
      'El instrumento de recolección de datos que habías planificado (encuesta, entrevista, observación) no está funcionando como esperabas. Los resultados son confusos o no responden a tus preguntas de investigación.',
    challenge:
      '¿Qué alternativas metodológicas implementarías? ¿Cómo validarías que tu nueva aproximación es más efectiva?',
    focus: 'problem-solving',
  },
  {
    title: 'La Defensa Académica',
    description:
      'Tu tutor te pide sustentar la pertinencia de tu muestra, la relevancia de tu enfoque teórico y la viabilidad de tu cronograma. Debes defender cada decisión metodológica.',
    challenge:
      '¿Cómo argumentarías la solidez de tu planteamiento? ¿Qué evidencias presentarías para respaldar tus elecciones metodológicas?',
    focus: 'justification',
  },
];

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch9JournalSchema = z.object({
  methodology: z.string().describe('Metodología escogida por el usuario'),
  scenarioResponses: z
    .string()
    .describe(
      'Situaciones hipotéticas planteadas al usuario y sus respuestas de cómo reaccionaría',
    ),
});

export function chapter9GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch9JournalSchema,
    9,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // Validation functions
  const validateMethodology = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha declarado claramente su metodología o enfoque de trabajo.
      Debe haber mencionado un enfoque específico como: investigación-acción, diseño centrado en el usuario,
      etnografía, design thinking, metodología mixta, investigación exploratoria, etc.
      
      Respuesta del usuario: {message}
      
      Responde true si ha declarado una metodología clara, false si necesita ser más específico.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          methodology: z.string().nullable(),
          clarity: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  const validateScenarioResponse = async (message: string, scenario: any) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha respondido adecuadamente al escenario simulado.
      Debe mostrar pensamiento estratégico, capacidad de adaptación y justificación metodológica.
      
      Escenario: {scenarioTitle}
      Desafío: {challenge}
      Respuesta del usuario: {message}
      
      Responde true si la respuesta muestra preparación metodológica, false si necesita más desarrollo.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          response: z.string().nullable(),
          strengths: z.string().nullable(),
          weaknesses: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({
      message,
      scenarioTitle: scenario.title,
      challenge: scenario.challenge,
    });
  };

  const validateOverallPreparedness = async (
    message: string,
    responses: string[],
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario está preparado para avanzar al territorio real del trabajo de grado.
      Considera la consistencia metodológica y la capacidad de defender su enfoque.
      
      Respuestas a los tres escenarios: {responses}
      Reflexión final del usuario: {message}
      
      Responde true si está preparado, false si necesita reforzar su metodología.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isReady: z.boolean(),
          overallAssessment: z.string().nullable(),
          recommendations: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({
      message,
      responses: responses.join(' | '),
    });
  };

  // Graph nodes
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita le describe al usuario ${state.userNickname || state.username} la zona de entrenamiento en 
        la alta montaña. Describe la escena de forma imaginativa: un terreno controlado pero desafiante.
        
        Manchita explica que esta será la última prueba antes de cruzar la frontera hacia el territorio real
        del trabajo de grado. Aquí pondrá a prueba sus herramientas metodológicas enfrentando simulaciones.
        
        Menciona que habrá obstáculos hipotéticos: usuarios imprevistos, herramientas que fallan, asesores exigentes.
        El objetivo es verificar si está bien preparado y si sus estrategias son sólidas.
        
        Mantén un tono serio pero alentador: esta es una preparación importante.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        nickname: state.userNickname || state.username,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const askForMethodology = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Antes de comenzar las simulaciones, Manchita necesita que el usuario declare claramente
        su metodología o enfoque de trabajo para el proyecto de grado.
        
        Pregunta específicamente: ¿Qué metodología o enfoque aplicarás? 
        
        Menciona ejemplos como: investigación-acción, diseño centrado en el usuario, etnografía, 
        design thinking, metodología mixta, investigación exploratoria, análisis de contenido, etc.
        
        Explica que esta declaración es esencial para diseñar las pruebas adecuadas.
        Mantén un tono instructivo pero amigable.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const getMethodology = async (state: StateType) => {
    const userMessage = interrupt('Esperando declaración de metodología');
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateMethodology(userMessage);

    if (!validation.isValid) {
      // Give Manchita tip about methodology clarity
      const clarityTip = manchitaTips[0]; // The 3-minute explanation tip
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita ser más específico sobre su metodología. Dale un consejo cálido. 
            Dile algo como: "¡Hey! Te voy a dar un tip de viajera experimentada:" y luego 
            comparte este consejo: "${clarityTip}". 
            Ayúdalo a entender que debe elegir una metodología específica para continuar con las simulaciones.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'askForMethodology',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'presentFirstScenario',
      update: {
        messages: [humanMessage],
        declaredMethodology: validation.methodology,
        scenarioIndex: 0,
        scenarioResponses: [],
      },
    });
  };

  const presentScenario = async (state: StateType) => {
    const currentScenario = simulationScenarios[state.scenarioIndex || 0];
    const isFirstScenario = !state.messages.some(
      (msg) =>
        (msg instanceof AIMessage || msg instanceof AIMessageChunk) &&
        String(msg.content).includes(currentScenario.title),
    );

    // Only include chapter-specific context on the first scenario, use base system prompt for repeats
    const systemMessage = isFirstScenario
      ? ChapterSystemMessage
      : new SystemMessage(SystemMessagePrompt);

    const prompt = ChatPromptTemplate.fromMessages([
      systemMessage,
      [
        'system',
        `Presenta el ${state.scenarioIndex === 0 ? 'siguiente' : state.scenarioIndex === 1 ? 'siguiente' : 'último'} desafío práctico:
        
        **${currentScenario.title}**
        
        Situación: ${currentScenario.description}
        
        Desafío: ${currentScenario.challenge}
        
        Metodología declarada por el usuario: ${state.declaredMethodology}
        
        Presenta este escenario de manera realista y envolvente. Haz que el usuario sienta
        que está enfrentando una situación real de su trabajo de grado.
        
        Pide al usuario que explique cómo respondería a este desafío, considerando su metodología declarada.
        Enfatiza que necesitas ver su capacidad de adaptación y justificación.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        scenarioIndex: state.scenarioIndex,
        declaredMethodology: state.declaredMethodology,
      },
      { tags: [RESPONSE_NODE] },
    );
    return {
      messages: [response],
      currentScenario: currentScenario,
    };
  };

  const getScenarioResponse = async (state: StateType) => {
    const userMessage = interrupt('Esperando respuesta al escenario simulado');
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateScenarioResponse(
      userMessage,
      state.currentScenario,
    );

    if (!validation.isValid) {
      // Give Manchita tip about methodology resilience
      const resilienceTip = manchitaTips[2]; // The methodology resilience tip
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita demostrar mayor preparación metodológica. Dale un consejo cálido. 
            Dile algo como: "¡Oye! Te voy a dar un tip:" y luego 
            comparte este consejo: "${resilienceTip}". 
            Ayúdalo a pensar más estratégicamente sobre cómo su metodología puede adaptarse a este desafío.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'presentScenario',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    const updatedResponses = [
      ...(state.scenarioResponses || []),
      validation.response,
    ];
    const nextIndex = (state.scenarioIndex || 0) + 1;

    if (nextIndex < simulationScenarios.length) {
      // Move to next scenario
      return new Command({
        goto: 'presentScenario',
        update: {
          messages: [humanMessage],
          scenarioIndex: nextIndex,
          scenarioResponses: updatedResponses,
        },
      });
    } else {
      // All scenarios completed, move to evaluation
      return new Command({
        goto: 'evaluatePreparedness',
        update: {
          messages: [humanMessage],
          scenarioResponses: updatedResponses,
        },
      });
    }
  };

  const evaluatePreparedness = async (state: StateType) => {
    const isFirstEvaluation = !state.messages.some(
      (msg) =>
        (msg instanceof AIMessage || msg instanceof AIMessageChunk) &&
        String(msg.content).includes('reflexión final'),
    );

    const systemMessage = isFirstEvaluation
      ? ChapterSystemMessage
      : new SystemMessage(SystemMessagePrompt);

    const prompt = ChatPromptTemplate.fromMessages([
      systemMessage,
      [
        'system',
        `Felicita al usuario por completar los desafíos prácticos.
        
        Desafíos completados:
        1. ${simulationScenarios[0].title}
        2. ${simulationScenarios[1].title}  
        3. ${simulationScenarios[2].title}
        
        Metodología utilizada: ${state.declaredMethodology}
        
        Ahora pide al usuario una reflexión final: ¿Cómo evalúa su preparación después de estas pruebas?
        ¿Qué aspectos de su metodología siente que están sólidos y cuáles necesitan refuerzo?
        
        Explica que esta autoevaluación determinará si está listo para avanzar.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        declaredMethodology: state.declaredMethodology,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const getFinalReflection = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando reflexión final sobre preparación',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateOverallPreparedness(
      userMessage,
      state.scenarioResponses || [],
    );

    if (!validation.isReady) {
      // Give Manchita tip about frontier readiness
      const frontierTip = manchitaTips[1]; // The frontier crossing tip
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita reforzar su preparación antes de continuar. Dale un consejo cálido pero firme. 
            Dile algo como: "¡Hey! Te voy a dar un consejo importante:" y luego 
            comparte este consejo: "${frontierTip}". 
            Recomienda qué aspectos específicos debe reforzar antes de intentar cruzar la frontera.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'evaluatePreparedness',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'finishChapter',
      update: {
        messages: [humanMessage],
        finalAssessment: validation.overallAssessment,
      },
    });
  };

  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `¡Felicita al usuario por su determinación y preparación! Ha logrado:
        - Declarar claramente su metodología: ${state.declaredMethodology}
        - Enfrentar y resolver desafíos prácticos complejos
        - Demostrar adaptabilidad y solidez metodológica
        - Reflexionar críticamente sobre su preparación
        
        Evaluación final: ${state.finalAssessment}
        
        Manchita otorga la insignia "Ensayista maestro" (+10 Mofids conceptuales).
        
        Felicítalo por haber superado estas pruebas. Sus herramientas metodológicas están
        bien afiladas y listo/a para enfrentar los desafíos reales del trabajo de grado.
        
        Termina con una reflexión inspiradora sobre estar preparado/a para el siguiente paso de su aventura.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        declaredMethodology: state.declaredMethodology,
        finalAssessment: state.finalAssessment,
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

  // Graph construction with scenario flow
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForMethodology', askForMethodology)
    .addNode('getMethodology', getMethodology, {
      ends: ['askForMethodology', 'presentFirstScenario'],
    })
    .addNode('presentFirstScenario', presentScenario)
    .addNode('presentScenario', presentScenario)
    .addNode('getScenarioResponse', getScenarioResponse, {
      ends: ['presentScenario', 'evaluatePreparedness'],
    })
    .addNode('evaluatePreparedness', evaluatePreparedness)
    .addNode('getFinalReflection', getFinalReflection, {
      ends: ['evaluatePreparedness', 'finishChapter'],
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
    .addEdge('chapterIntro', 'askForMethodology')
    .addEdge('askForMethodology', 'getMethodology')
    .addEdge('presentFirstScenario', 'getScenarioResponse')
    .addEdge('presentScenario', 'getScenarioResponse')
    .addEdge('evaluatePreparedness', 'getFinalReflection')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
