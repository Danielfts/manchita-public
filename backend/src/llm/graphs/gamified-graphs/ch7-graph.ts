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
Nombre del capítulo: Capítulo 7: Elección del Rumbo: Rutas y Premisas

Nota: Visualizar el tiempo como un recurso finito que se agota. Considerar recursos económicos.

Objetivo: Guiar al estudiante en la formulación clara de su pregunta orientadora, hipótesis o premisa de diseño, a través de una toma de decisión estratégica entre diversas rutas posibles, considerando coherencia, viabilidad y afinidad con el propósito del proyecto.

Narrativa de Travesía: En la travesía, el explorador alcanza una meseta elevada desde donde se abren múltiples senderos. En ese punto, un comerciante viajero, cubierto con un sombrero ancho y un morral lleno de mapas desgastados por el tiempo, aparece en el camino.

El comerciante despliega sobre una manta cuatro rutas distintas, cada una con su propio diseño, pendientes, valles y potenciales tesoros conceptuales. Estas representan diferentes formas de abordar el tema y la problemática: unas se basan en la exploración visual, otras en estudios con usuarios, algunas cruzan por métodos más analíticos.

Sin embargo, el comerciante menciona algo más: "Hay una ruta secreta que pocos conocen. No es para cualquiera. Requiere visión, compromiso y 20 Mofids acumulados en tu bitácora. Si decides obtenerla, te daré este mapa antiguo, sellado con la experiencia de caminantes que alcanzaron tierras lejanas. Pero cuidado, esa ruta no puede ser devuelta una vez desplegada."
`;

const manchitaTip = `Cada decisión en tu Trabajo de Grado (tema, enfoque, usuario, formato) implica una renuncia. No trates de hacer un proyecto totalizador. Aprende a elegir con base en lo que puedas sustentar, no en lo que "deberías hacer".`;

// Four routes the merchant offers to design students
const projectRoutes = [
  'Ruta de Investigación Visual: Enfocada en el análisis e interpretación de elementos visuales, tendencias estéticas y comunicación gráfica. Ideal para proyectos que buscan entender cómo las imágenes, colores y formas comunican mensajes específicos.',
  'Ruta de Experiencia de Usuario: Centrada en comprender las necesidades, comportamientos y emociones de las personas. Perfect para proyectos que desarrollan productos, servicios o interfaces pensando en la interacción humana.',
  'Ruta de Innovación Social: Orientada hacia la solución de problemáticas comunitarias a través del diseño. Adecuada para proyectos que buscan impacto social y transformación de realidades específicas.',
  'Ruta de Experimentación Material: Dirigida a la exploración de nuevos materiales, técnicas y procesos de producción. Ideal para proyectos que innovan en métodos de fabricación, sostenibilidad o propiedades técnicas.',
];

// Random activities arrays
const goldActivity = {
  scenario: 'Te encontraste una bolsa de monedas de oro.',
  challenge:
    'Plantea un aumento hipotético de presupuesto de $20.000.000 COP en tu proyecto.',
  type: 'gold',
};

const lossActivity = {
  scenario: 'Perdiste parte del dinero de tu alforja.',
  challenge:
    'Plantea una reducción de 1/4 del presupuesto original. ¿Qué sacrificarías sin afectar la calidad significativamente?',
  type: 'loss',
};

const activities = [goldActivity, lossActivity];

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch7JournalSchema = z.object({
  chosenRoute: z
    .string()
    .describe(
      'Ruta escogida por el usuario para su trabajo de grado: pregunta orientadora, hipótesis o premisa de diseño',
    ),
  budgetIncreaseStrategy: z
    .string()
    .nullable()
    .describe(
      'Estrategia para el caso hipotético de un aumento de presupuesto (opcional)',
    ),
  budgetReductionStrategy: z
    .string()
    .nullable()
    .describe(
      'Estrategia para el caso hipotético de una reducción de presupuesto (opcional)',
    ),
});

export function chapter7GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch7JournalSchema,
    7,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // Validation functions
  const validateProjectContext = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha proporcionado suficiente contexto sobre su proyecto de diseño.
      El mensaje debe incluir información sobre: tema general, problemática que busca abordar, o área de interés.
      
      Mensaje del usuario: {message}
      
      Responde true si el contexto es adecuado para continuar, false si necesita más información.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          extractedContext: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  const validateRouteChoice = async (message: string, routes: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha seleccionado una ruta y proporcionado una justificación adecuada.
      Debe haber elegido una de las rutas presentadas y explicar por qué es coherente con su proyecto.
      
      Rutas disponibles: {routes}
      Respuesta del usuario: {message}
      
      Responde true si la elección tiene justificación coherente, false si necesita mejor argumentación.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          selectedRoute: z.string().nullable(),
          justification: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message, routes });
  };

  const validateActivityResponse = async (message: string, activity: any) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha respondido coherentemente al reto del presupuesto.
      La respuesta debe mostrar pensamiento estratégico sobre cómo manejaría el cambio presupuestal.
      
      Reto: {challenge}
      Respuesta del usuario: {message}
      
      Responde true si la respuesta es coherente y reflexiva, false si necesita más desarrollo.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          reasoning: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message, challenge: activity.challenge });
  };

  const validatePremiseFormulation = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha formulado una pregunta orientadora, hipótesis o premisa de diseño clara.
      Debe ser específica, investigable/desarrollable y estar alineada con su proyecto.
      
      Formulación del usuario: {message}
      
      Responde true si es una premisa clara y viable, false si necesita refinamiento.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          premise: z.string().nullable(),
          clarity: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // Graph nodes
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita le describe al usuario ${state.userNickname || state.username} la meseta elevada a la que acaban de llegar.
        Menciona que se vislumbran múltiples senderos divergentes pero que aún no los conocen en detalle.
        Crea expectativa sobre el comerciante viajero que está por aparecer.
        Mantén la narrativa aventurera y misteriosa. No reveles aún las rutas específicas.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke(
        { nickname: state.userNickname || state.username },
        { tags: [RESPONSE_NODE] },
      );
    return { messages: [response] };
  };

  const askForProjectContext = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Antes de que el comerciante pueda mostrar las rutas adecuadas, Manchita necesita conocer el contexto del proyecto del usuario.
        Pregunta sobre: el tema general de su trabajo de grado, la problemática que busca abordar, o el área de diseño que más le interesa.
        Mantén un tono conversacional y empático. Explica que esta información ayudará al comerciante a presentar las mejores opciones.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const getProjectContext = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando contexto del proyecto del usuario',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateProjectContext(userMessage);

    if (!validation.isValid) {
      // Give Manchita tip for vague descriptions
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita proporcionar más contexto. Dale un consejo cálido. 
            Dile algo como: "¡Oye! Te voy a dar un tip de exploradora experimentada:" y luego 
            ayúdalo a entender qué información específica necesita el comerciante para poder 
            mostrarle las rutas más adecuadas. Motívalo a ser más específico sobre su proyecto.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'askForProjectContext',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'presentMerchantAndRoutes',
      update: {
        messages: [humanMessage],
        projectContext: validation.extractedContext || userMessage,
      },
    });
  };

  const presentMerchantAndRoutes = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Ahora presenta al comerciante viajero de manera dramática. Describe su apariencia: sombrero ancho, morral con mapas desgastados.
        
        El comerciante despliega las siguientes cuatro rutas sobre su manta:
        ${projectRoutes.map((route, i) => `${i + 1}. ${route}`).join('\n')}
        
        Además, menciona misteriosamente la ruta secreta que requiere "20 Mofids acumulados" (pero no implementes lógica funcional, solo menciónalo narrativamente).
        
        Contexto del proyecto del usuario: ${state.projectContext || 'proyecto de diseño'}
        
        Presenta las rutas de manera atractiva y pide al usuario que seleccione una, explicando por qué es coherente con su proyecto.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke(
        { projectContext: state.projectContext },
        { tags: [RESPONSE_NODE] },
      );
    return { messages: [response] };
  };

  const getRouteChoice = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando selección y justificación de ruta',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateRouteChoice(
      userMessage,
      projectRoutes.join('\n'),
    );

    if (!validation.isValid) {
      // Give Manchita tip about decision making
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario no ha justificado adecuadamente su elección de ruta. Dale un consejo cálido. 
            Dile algo como: "¡Hey! Te voy a dar un consejo de viajera experimentada:" y luego comparte 
            este tip adaptado a la situación: "${manchitaTip}". 
            Después motívalo a elegir una ruta específica y explicar por qué es la más adecuada para su proyecto.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'presentMerchantAndRoutes',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'randomActivity',
      update: {
        messages: [humanMessage],
        selectedRoute: validation.selectedRoute,
        routeJustification: validation.justification,
      },
    });
  };

  const randomActivity = async (state: StateType) => {
    const selectedActivity = pickRandom(activities)!;

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Después de elegir la ruta, le sucede algo inesperado al viajero:
        
        Escenario: ${selectedActivity.scenario}
        Reto: ${selectedActivity.challenge}
        
        Presenta esta situación de manera narrativa y dramática. Explica que debe demostrar 
        su capacidad de adaptación y pensamiento estratégico. Una respuesta coherente le otorga puntos conceptuales.
        
        Pide al usuario que responda al reto mostrando cómo manejaría esta situación presupuestal.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return {
      messages: [response],
      currentActivity: selectedActivity,
    };
  };

  const getActivityResponse = async (state: StateType) => {
    const userMessage = interrupt('Esperando respuesta al reto presupuestal');
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateActivityResponse(
      userMessage,
      state.currentActivity,
    );

    if (!validation.isValid) {
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita pensar más estratégicamente sobre el presupuesto. 
            Ayúdalo a reflexionar sobre qué elementos son esenciales vs. deseables en su proyecto. 
            Motívalo a ser más específico sobre las decisiones que tomaría.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'randomActivity',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'formulatePremise',
      update: {
        messages: [humanMessage],
        activityResponse: validation.reasoning,
      },
    });
  };

  const formulatePremise = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Ahora que el usuario ha elegido su ruta (${state.selectedRoute}) y demostrado capacidad de adaptación,
        es momento de cristalizar todo en una pregunta orientadora, hipótesis o premisa de diseño clara.
        
        Manchita explica que esta formulación será la brújula que guíe todo el proyecto. Debe ser:
        - Específica y clara
        - Investigable o desarrollable en el tiempo disponible
        - Alineada con la ruta elegida y el contexto del proyecto
        
        Pide al usuario que formule su pregunta orientadora o premisa de diseño, considerando todo lo explorado hasta ahora.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        selectedRoute: state.selectedRoute,
        projectContext: state.projectContext,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const getPremiseResponse = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando formulación de la pregunta orientadora o premisa',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validatePremiseFormulation(userMessage);

    if (!validation.isValid) {
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `La premisa necesita refinamiento. Dale un consejo cálido sobre la importancia de una 
            formulación clara. Recuérdale que una buena pregunta orientadora define el rumbo de todo el proyecto. 
            Ayúdalo a ser más específico y enfocado.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'formulatePremise',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'finishChapter',
      update: {
        messages: [humanMessage],
        finalPremise: validation.premise,
      },
    });
  };

  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `¡Felicita al usuario por completar el Capítulo 7! Ha logrado:
        - Elegir una ruta estratégica: ${state.selectedRoute}
        - Demostrar adaptabilidad ante cambios presupuestales
        - Formular una premisa clara: ${state.finalPremise}
        
        Manchita otorga la insignia "Selector de rutas" (+10 Mofids conceptuales).
        El comerciante se despide satisfecho y el camino hacia el Capítulo 8 se abre.
        
        Termina con una reflexión inspiradora sobre la importancia de las decisiones estratégicas en el viaje académico.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        selectedRoute: state.selectedRoute,
        finalPremise: state.finalPremise,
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

  // Graph construction
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForProjectContext', askForProjectContext)
    .addNode('getProjectContext', getProjectContext, {
      ends: ['askForProjectContext', 'presentMerchantAndRoutes'],
    })
    .addNode('presentMerchantAndRoutes', presentMerchantAndRoutes)
    .addNode('getRouteChoice', getRouteChoice, {
      ends: ['presentMerchantAndRoutes', 'randomActivity'],
    })
    .addNode('randomActivity', randomActivity)
    .addNode('getActivityResponse', getActivityResponse, {
      ends: ['randomActivity', 'formulatePremise'],
    })
    .addNode('formulatePremise', formulatePremise)
    .addNode('getPremiseResponse', getPremiseResponse, {
      ends: ['formulatePremise', 'finishChapter'],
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
    .addEdge('chapterIntro', 'askForProjectContext')
    .addEdge('askForProjectContext', 'getProjectContext')
    .addEdge('presentMerchantAndRoutes', 'getRouteChoice')
    .addEdge('randomActivity', 'getActivityResponse')
    .addEdge('formulatePremise', 'getPremiseResponse')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
