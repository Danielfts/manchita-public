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
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 5 - Encuentro en el refugio

Objetivo: Guiar al estudiante en la identificación de actores clave que acompañarán o participarán en su proceso de trabajo de grado. Ayuda en la definición de trabajo individual o en parejas. Esto incluye usuarios, comunidades, aliados institucionales o profesionales, y el reconocimiento de aspectos éticos y legales en su vinculación.

Narrativa de la travesía: El explorador llega a un refugio en medio del trayecto. Allí, otros caminantes se reúnen: algunos llevan herramientas, otros ofrecen relatos de experiencias pasadas, y unos pocos simplemente buscan ayudar o ser parte de la travesía de alguien más.
El viajero debe decidir con quién desea compartir su marcha. ¿Es la carga de tu trabajo muy pesada y deberías asumirla con otro compañero?, ¿Necesita una comunidad que le brinde contexto? ¿Un usuario clave que aporte desde la experiencia? ¿Un tutor o un aliado técnico que lo oriente en la parte operativa? No todos los caminantes son adecuados para cada ruta, y algunos podrían representar incluso un riesgo si no hay claridad en las reglas del viaje conjunto.
Este momento exige observar, escuchar, evaluar afinidades y trazar límites éticos claros.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch5JournalSchema = z.object({
  strategicAlly: z
    .string()
    .describe('Registro del aliado estratégico seleccionado'),
  allyJustification: z
    .string()
    .describe('Justificación de la elección del aliado'),
  ethicalConsiderations: z
    .string()
    .describe(
      'Aspectos éticos considerados en relación al aliado seleccionado',
    ),
});

export function chapter5GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch5JournalSchema,
    5,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // ─── Node: chapterIntro ────────────────────────────────────────────
  // Narrates arrival at the refuge and encourages the user to explore.
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Acabas de llegar con el usuario {nickname} a un refugio en el que encuentran otros caminantes. Incentiva al usuario para que caminen y conozcan a algunos de estos personajes. No le digas nada mas que esto.`,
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

  // ─── Node: askForProjectFocus ──────────────────────────────────────
  // Asks the student to describe their project focus, goals, and
  // what kind of human interaction or contextual support they need.
  const askForProjectFocus = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Ahora que el usuario ha conocido el refugio, es momento de que reflexione
        sobre su propio camino. Pídele al usuario que te cuente:
        1. ¿Cuál es el enfoque de su proyecto de grado?
        2. ¿Qué desea lograr con este proyecto?
        3. ¿Qué tipo de interacción humana o contextual necesita para su proyecto?
           (por ejemplo: una comunidad que le brinde contexto, un usuario clave,
           un aliado técnico, un compañero de trabajo, etc.)
        
        Hazlo de forma narrativa, como si estuvieran sentados alrededor de una
        fogata en el refugio y fuera el momento de compartir historias de viaje.
        Sé cálido pero directo. No le des las respuestas, solo las preguntas.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateProjectFocus ───────────────────────────────
  // Checks whether the user's message describes a meaningful project
  // focus with some notion of goals and interaction needs.
  const validateProjectFocus = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador académico. Determina si el mensaje del usuario describe
      de manera satisfactoria el enfoque de su proyecto de grado. Para ser 
      satisfactorio, el mensaje debe incluir al menos:
      - Una mención del tema o enfoque del proyecto (aunque sea general).
      - Alguna idea de lo que desea lograr o hacia dónde apunta.
      
      No es necesario que sea perfecto ni muy detallado, pero debe ser un 
      intento genuino, no una respuesta vacía, evasiva o sin sentido.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(
            `true si el usuario describe de forma mínimamente satisfactoria 
            su enfoque de proyecto. false si la respuesta es vacía, evasiva, 
            sin sentido o no menciona ningún tema o meta.`,
          ),
        }),
      ),
    );
    const result = await chain.invoke({ message });
    return result.satisfactory;
  };

  // ─── Node: getProjectFocus (interrupt) ─────────────────────────────
  // Waits for user input, validates it, and routes accordingly.
  // LOOP 1: loops back to askForProjectFocus if unsatisfactory.
  const getProjectFocus = async (state: StateType) => {
    const userMessage: string = interrupt('Wait for user project focus');
    const satisfactory = await validateProjectFocus(userMessage);
    const goto = satisfactory ? 'presentAllyProfiles' : 'askForProjectFocus';
    return new Command({
      goto,
      update: { messages: [new HumanMessage(userMessage)] },
    });
  };

  // ─── Node: presentAllyProfiles ─────────────────────────────────────
  // Manchita presents 4 narrative ally profile cards (fichas) based on
  // the student's project focus. Each archetype is adapted to the
  // student's context.
  const presentAllyProfiles = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Basándote en lo que el usuario ha compartido sobre su proyecto, presenta
        cuatro perfiles de posibles aliados que el usuario podría encontrar en el
        refugio. Preséntalos como fichas narrativas de personajes simbólicos que 
        el usuario se encuentra en el refugio. Cada ficha debe estar adaptada al
        contexto del proyecto del usuario.

        Los cuatro arquetipos de aliados son:

        1. **"El artesano local"** — Representa al usuario primario: alguien de 
           la comunidad o contexto del proyecto que vive la realidad que el 
           estudiante quiere abordar. Tiene experiencia de primera mano.

        2. **"La docente de comunidad"** — Representa al aliado institucional: 
           alguien con conexiones formales, conocimiento del sistema educativo o 
           institucional, que puede abrir puertas y facilitar procesos.

        3. **"El colectivo cultural"** — Representa al grupo colaborador: un 
           colectivo, comunidad organizada o grupo de trabajo que podría aportar 
           diversidad de perspectivas y fuerza colectiva al proyecto.

        4. **"La empresa interesada en innovación"** — Representa al aliado 
           estratégico: una organización, empresa o entidad que podría aportar 
           recursos, visibilidad o un enfoque profesional al proyecto.

        Para cada ficha, describe brevemente:
        - Quién es este personaje en el contexto del refugio (narrativa).
        - Qué podría aportar al viaje del usuario (valor para el proyecto).
        - Qué tipo de compromiso o riesgo implica vincularse con este aliado.

        Presenta las fichas de forma atractiva y narrativa. Al final, invita al
        usuario a elegir con quién desea avanzar, justificar su decisión y 
        plantear una estrategia para ese vínculo.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Node: askForAllySelection ─────────────────────────────────────
  // Asks the student to choose an ally, justify, and propose a strategy.
  const askForAllySelection = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario ya ha visto los perfiles de los aliados. Ahora pídele que:
        1. Elija con cuál (o cuáles) de estos aliados desea avanzar.
        2. Justifique por qué eligió a ese aliado y no a los demás.
        3. Plantee una estrategia inicial para establecer ese vínculo: ¿cómo 
           se acercaría?, ¿qué le propondría?, ¿qué esperaría de esa alianza?
        
        Si el usuario ya dio una respuesta previa pero fue insuficiente, 
        ayúdale indicándole qué le faltó (por ejemplo: faltó la justificación, 
        o no planteó una estrategia clara). Sé guía, no juez.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateAllySelection ──────────────────────────────
  // Checks that the user selected an ally, justified the choice, and
  // proposed a strategy for the relationship.
  const validateAllySelection = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador académico especializado en proyectos de diseño.
      Evalúa si el mensaje del usuario cumple con los tres criterios 
      necesarios para una selección de aliado satisfactoria:

      1. **Selección clara**: El usuario indica con quién desea trabajar 
         (puede ser uno o más aliados).
      2. **Justificación**: El usuario explica por qué eligió a ese aliado, 
         con algún razonamiento vinculado a su proyecto.
      3. **Estrategia**: El usuario propone al menos una idea de cómo 
         establecería el vínculo o trabajaría con ese aliado.

      No es necesario que sea perfecto, pero los tres elementos deben estar
      presentes al menos de forma básica. Una respuesta que solo dice 
      "el artesano" sin justificación ni estrategia NO es satisfactoria.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(
            `true si el usuario cumple con los tres criterios (selección, 
            justificación y estrategia). false de lo contrario.`,
          ),
        }),
      ),
    );
    const result = await chain.invoke({ message });
    return result.satisfactory;
  };

  // ─── Node: getAllySelection (interrupt) ────────────────────────────
  // Waits for user input, validates the selection, and routes.
  // LOOP 2: loops back to askForAllySelection if unsatisfactory.
  const getAllySelection = async (state: StateType) => {
    const userMessage: string = interrupt('Wait for user ally selection');
    const satisfactory = await validateAllySelection(userMessage);
    const goto = satisfactory ? 'askForEthicalReview' : 'askForAllySelection';
    return new Command({
      goto,
      update: { messages: [new HumanMessage(userMessage)] },
    });
  };

  // ─── Node: askForEthicalReview ─────────────────────────────────────
  // Presents an ethical mini-checklist and asks the student to reflect
  // on legal, ethical, and institutional aspects of their chosen alliance.
  const askForEthicalReview = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario ya ha elegido su aliado y planteado una estrategia. Antes 
        de continuar el viaje, es necesario revisar los aspectos éticos y 
        legales de esta alianza. Presenta al usuario un mini-checklist ético 
        y pídele que reflexione sobre cada punto en relación con su aliado 
        elegido y su proyecto.

        Los puntos del checklist son:
        - **Consentimiento informado**: ¿Las personas involucradas sabrán 
          claramente en qué consiste el proyecto y cómo participarán?
        - **Permisos institucionales**: ¿Se necesitan autorizaciones de alguna 
          institución, comunidad o entidad para trabajar con este aliado?
        - **Protección de datos y privacidad**: ¿Cómo se manejarán los datos 
          personales o la información sensible de los participantes?
        - **Conflictos de interés**: ¿Existe algún beneficio personal, económico
          o de poder que pueda comprometer la objetividad del proyecto?
        - **Reciprocidad y beneficio mutuo**: ¿Qué gana el aliado con esta 
          vinculación? ¿Es una relación equitativa?

        Presenta estos puntos de forma narrativa, como si fueran "reglas del 
        refugio" que todo viajero debe revisar antes de partir con un 
        compañero. Pídele al usuario que responda considerando su caso 
        concreto.
        
        Si el usuario ya intentó responder pero su respuesta fue insuficiente,
        indícale qué aspectos le faltó abordar y motívalo a complementar su 
        reflexión.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateEthicalReview ──────────────────────────────
  // Checks that the user addressed the ethical considerations in a
  // meaningful way (not empty, evasive, or superficial).
  const validateEthicalReview = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador de ética en proyectos académicos de diseño.
      Evalúa si el mensaje del usuario aborda de manera satisfactoria 
      los aspectos éticos de su vinculación con un aliado para su 
      proyecto de grado.

      Para ser satisfactorio, el usuario debe haber reflexionado sobre 
      al menos dos de los siguientes aspectos:
      - Consentimiento informado
      - Permisos institucionales
      - Protección de datos y privacidad
      - Conflictos de interés
      - Reciprocidad y beneficio mutuo

      No se requiere que sea perfecto ni exhaustivo, pero debe ser un 
      esfuerzo genuino de reflexión, no una respuesta vacía, evasiva o 
      genérica como "sí, todo bien" o "no hay problema".

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(
            `true si el usuario reflexiona de forma mínimamente satisfactoria
            sobre al menos dos aspectos éticos. false si la respuesta es 
            vacía, evasiva, superficial o no aborda ningún aspecto ético.`,
          ),
        }),
      ),
    );
    const result = await chain.invoke({ message });
    return result.satisfactory;
  };

  // ─── Node: getEthicalReview (interrupt) ────────────────────────────
  // Waits for user input on ethical review, validates, and routes.
  // LOOP 3: loops back to askForEthicalReview if unsatisfactory.
  const getEthicalReview = async (state: StateType) => {
    const userMessage: string = interrupt('Wait for user ethical review');
    const satisfactory = await validateEthicalReview(userMessage);
    const goto = satisfactory ? 'finishChapter' : 'askForEthicalReview';
    return new Command({
      goto,
      update: { messages: [new HumanMessage(userMessage)] },
    });
  };

  // ─── Node: finishChapter ───────────────────────────────────────────
  // Summarizes the student's journey: project focus, selected ally,
  // justification, strategy, and ethical considerations. Congratulates
  // and motivates them to continue.
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario ha completado exitosamente este capítulo. Ha descrito su 
        enfoque de proyecto, ha elegido un aliado, justificado su elección,
        planteado una estrategia y reflexionado sobre los aspectos éticos.

        Haz un resumen narrativo de lo que el usuario logró en este capítulo:
        1. Recuérdale brevemente cuál fue el enfoque de proyecto que compartió.
        2. Menciona al aliado que eligió y por qué.
        3. Destaca la estrategia que planteó para ese vínculo.
        4. Reconoce su reflexión ética y la importancia de estos aspectos.

        Felicítalo con entusiasmo por completar esta etapa del viaje. 
        Reconócelo como un explorador que sabe elegir bien a sus compañeros 
        de ruta. Motívalo a seguir adelante en la aventura.
        
        No le preguntes si quiere hacer algo más ni le ofrezcas opciones 
        adicionales. El capítulo ha terminado.`,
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

  // ─── Graph wiring ─────────────────────────────────────────────────
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForProjectFocus', askForProjectFocus)
    .addNode('getProjectFocus', getProjectFocus, {
      ends: ['presentAllyProfiles', 'askForProjectFocus'],
    })
    .addNode('presentAllyProfiles', presentAllyProfiles)
    .addNode('askForAllySelection', askForAllySelection)
    .addNode('getAllySelection', getAllySelection, {
      ends: ['askForEthicalReview', 'askForAllySelection'],
    })
    .addNode('askForEthicalReview', askForEthicalReview)
    .addNode('getEthicalReview', getEthicalReview, {
      ends: ['finishChapter', 'askForEthicalReview'],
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
    .addEdge('chapterIntro', 'askForProjectFocus')
    .addEdge('askForProjectFocus', 'getProjectFocus')
    .addEdge('presentAllyProfiles', 'askForAllySelection')
    .addEdge('askForAllySelection', 'getAllySelection')
    .addEdge('askForEthicalReview', 'getEthicalReview')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
