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
Nombre del capítulo: Capítulo 8: El Poblado de las Decisiones: Ayuda para cruzar la frontera

Insignia requerida: 🏅 Selector de rutas.

Objetivo: Desarrollar la capacidad del estudiante para tomar decisiones estratégicas bajo condiciones específicas, explorando cómo los vínculos, restricciones y prioridades influyen en la forma de estructurar su proyecto.

Narrativa de Viaje: El explorador llega a un pequeño poblado escondido entre colinas, justo antes de la frontera del nuevo territorio. Allí, las rutas se vuelven menos claras y el terreno más demandante. Para continuar, necesitará apoyo.

En el centro del poblado hay una mesa de piedra, donde los caminantes pueden tirar unos dados rústicos. Cada lanzamiento activa una posible forma de ayuda ofrecida por uno de los habitantes del pueblo. Sin embargo, cada ayuda conlleva una condición, una transformación o una renuncia.

El usuario puede aceptar la primera ayuda que salga… o arriesgarse a tirar los dados de nuevo. Cada nueva tirada le costará 5 Mofids (la moneda de la travesía).
`;

const manchitaTips = [
  'No hay ayuda gratuita, viajero. Cada guía deja una huella. Lo importante no es esquivar condiciones, sino transformarlas en aliados de tu camino.',
  'Tu metodología debe responder a tu pregunta o propósito, no al revés. Antes de aplicar una herramienta, asegúrate de saber por qué, para qué y cómo la usarás.',
  'Probar tus herramientas antes de escalar no es desconfianza, es sabiduría. Quien ensaya con seriedad, tropieza menos en la travesía real.',
];

// Seven village helpers with their conditions
const villageHelpers = [
  {
    name: 'El Alcalde del Pueblo',
    quote:
      'Puedo abrirte una ruta rápida por los caminos institucionales… pero deberás aceptar ciertas restricciones.',
    condition:
      'Tu proyecto debe alinearse con alguna normativa o estructura institucional (marco legal, política pública, etc.).',
    focus: 'institutional',
  },
  {
    name: 'La Madre del Mensaje',
    quote:
      'Mi hijo partió hacia la frontera. Si decides llevarle mi recado, tu proyecto debe conmover.',
    condition:
      'Tu propuesta debe generar alguna respuesta emocional o conexión afectiva con el usuario o espectador.',
    focus: 'emotional',
  },
  {
    name: 'El Viajero Minimalista',
    quote:
      'Puedo guiarte por un atajo silencioso, pero tus señales visuales deben ser más simples, como siempre digo, menos, es más.',
    condition:
      'El proyecto deberá simplificarse gráficamente o explorar formas accesibles de representación.',
    focus: 'visual',
  },
  {
    name: 'El Sabio del Mirador',
    quote:
      'Te dejaré pasar si puedes demostrar que no caminas solo. Dime: ¿qué autor o teoría te acompaña?',
    condition:
      'El proyecto debe incluir al menos un referente teórico o investigación previa que fundamente su enfoque.',
    focus: 'theoretical',
  },
  {
    name: 'El Estadista Metódico',
    quote: 'Te daré los datos para seguir si tú me das los tuyos.',
    condition:
      'Tu proyecto debe tener datos estadísticos, demografía o alguna métrica que sirva para sustentar.',
    focus: 'analytical',
  },
  {
    name: 'El Inventor Despierto',
    quote: 'Te prestaré mis herramientas, pero deberás crear algo novedoso.',
    condition:
      'El proyecto debe tener un componente de innovación o novedoso, también se puede considerar el uso de la tecnología.',
    focus: 'innovation',
  },
  {
    name: 'El Guardabosques Comprometido',
    quote:
      'El bosque tiene los mejores accesos a la frontera… si prometes cuidarlo te las doy.',
    condition:
      'Tu proyecto debe contemplar algún aspecto de sostenibilidad o impacto social positivo.',
    focus: 'sustainability',
  },
];

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch8JournalSchema = z.object({
  chosenCharacter: z
    .string()
    .describe('Registro del personaje escogido por el usuario'),
  projectAdjustments: z
    .string()
    .describe(
      'Explicación de los cambios que se deben realizar en el trabajo de grado en relación al personaje escogido',
    ),
});

export function chapter8GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch8JournalSchema,
    8,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // Validation functions
  const validatePlayerDecision = async (message: string, helper: any) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha tomado una decisión clara sobre la ayuda ofrecida.
      Debe haber elegido ACEPTAR la ayuda y condición, o RECHAZAR para tirar los dados de nuevo.
      
      Ayuda ofrecida por: {helperName}
      Condición: {condition}
      Respuesta del usuario: {message}
      
      Responde true si la decisión es clara (acepta o rechaza), false si necesita aclaración.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          decision: z.enum(['accept', 'reject']).nullable(),
          reasoning: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({
      message,
      helperName: helper.name,
      condition: helper.condition,
    });
  };

  const validateProjectAdjustment = async (message: string, helper: any) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha integrado adecuadamente la condición en su proyecto.
      Debe mostrar cómo adaptará específicamente su trabajo para cumplir con la condición.
      
      Condición a integrar: {condition}
      Propuesta de integración del usuario: {message}
      
      Responde true si la integración es coherente y específica, false si necesita más desarrollo.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          adjustment: z.string().nullable(),
          coherence: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({
      message,
      condition: helper.condition,
    });
  };

  // Graph nodes
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita le describe al usuario ${state.userNickname || state.username} el poblado entre las colinas
        al que acaban de llegar. Describe la atmósfera: un lugar de tránsito antes de la frontera.
        
        Manchita explica la mesa de piedra en el centro del pueblo donde se tiran los dados rústicos.
        Menciona que cada lanzamiento conecta con un habitante que ofrece ayuda, pero siempre con una condición.
        
        Crea expectativa sobre el sistema de elección: aceptar la primera ayuda o arriesgarse a otra tirada.
        Mantén el tono aventurero pero serio sobre las decisiones que vienen.`,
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

  const askToRollDice = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita invita al usuario a acercarse a la mesa de piedra para tirar los dados rústicos.
        
        Si es la primera tirada, explica que es gratuita. Si ya ha tirado antes, menciona que cada nueva tirada cuesta 5 Mofids conceptuales (pero no implementes lógica funcional, solo menciónalo narrativamente).
        
        Describe dramáticamente la acción de tirar los dados: el sonido contra la piedra, la expectativa...
        Pregunta si está listo para tirar los dados y descubrir qué habitante del pueblo se acercará a ofrecer ayuda.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const rollDiceAndPresentHelper = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando confirmación para tirar los dados',
    );
    const humanMessage = new HumanMessage(userMessage);

    // Roll the dice - select random helper
    const selectedHelper = pickRandom(villageHelpers)!;

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Los dados han sido lanzados y se acerca un habitante del pueblo:
        
        **${selectedHelper.name}** se aproxima lentamente y dice:
        "${selectedHelper.quote}"
        
        **Condición:** ${selectedHelper.condition}
        
        Presenta este encuentro de manera dramática y teatral. Describe la apariencia y personalidad del personaje.
        Enfatiza la condición como algo serio que transformará el proyecto del usuario.
        
        Pregunta al usuario si ACEPTA esta ayuda y su condición, o si prefiere RECHAZAR y tirar los dados de nuevo (con el costo mencionado).`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });

    return {
      messages: [humanMessage, response],
      currentHelper: selectedHelper,
    };
  };

  const getPlayerDecision = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando decisión del jugador: aceptar o rechazar la ayuda',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validatePlayerDecision(
      userMessage,
      state.currentHelper,
    );

    if (!validation.isValid) {
      // Give Manchita tip about decision making
      const randomTip = pickRandom(manchitaTips)!;
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario no ha tomado una decisión clara. Dale un consejo cálido. 
            Dile algo como: "¡Oye! Te voy a dar un tip de viajera experimentada:" y luego 
            comparte este consejo adaptado a la situación: "${randomTip}". 
            Después ayúdalo a entender que debe decidir claramente entre ACEPTAR o RECHAZAR la ayuda.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'askToRollDice',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    if (validation.decision === 'reject') {
      return new Command({
        goto: 'askToRollDice',
        update: {
          messages: [humanMessage],
          rollCount: (state.rollCount || 0) + 1,
        },
      });
    }

    // User accepted the help
    return new Command({
      goto: 'explainProjectAdjustment',
      update: {
        messages: [humanMessage],
        acceptedHelper: state.currentHelper,
      },
    });
  };

  const explainProjectAdjustment = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `El usuario ha aceptado la ayuda de ${state.acceptedHelper.name} y su condición.
        
        Condición aceptada: ${state.acceptedHelper.condition}
        
        Manchita explica que ahora debe demostrar cómo integrará esta condición en su proyecto estratégicamente.
        No se trata solo de "agregar" algo, sino de repensar aspectos del proyecto para que la condición se vuelva una fortaleza.
        
        Pide al usuario que explique específicamente:
        - Cómo adaptará su proyecto para cumplir esta condición
        - Qué cambios o ajustes realizará
        - Cómo esta condición puede fortalecer su propuesta
        
        Enfatiza que esta reflexión es clave para demostrar pensamiento estratégico.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        helperName: state.acceptedHelper.name,
        condition: state.acceptedHelper.condition,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const getProjectAdjustment = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando ajuste del proyecto según la condición',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateProjectAdjustment(
      userMessage,
      state.acceptedHelper,
    );

    if (!validation.isValid) {
      // Give Manchita tip about methodology and conditions
      const methodologyTip = manchitaTips[1]; // The methodology tip
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `El usuario necesita pensar más estratégicamente sobre la integración. 
            Dale un consejo cálido. Dile algo como: "¡Hey! Te voy a dar un tip:" y luego 
            comparte este consejo: "${methodologyTip}". 
            Ayúdalo a ser más específico sobre cómo transformará la condición en una fortaleza de su proyecto.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'explainProjectAdjustment',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'finishChapter',
      update: {
        messages: [humanMessage],
        projectAdjustment: validation.adjustment,
      },
    });
  };

  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `¡Felicita al usuario por completar el Capítulo 8! Ha logrado:
        - Navegar el sistema de decisiones del poblado
        - Aceptar la ayuda de: ${state.acceptedHelper.name}
        - Integrar estratégicamente la condición: ${state.acceptedHelper.condition}
        - Demostrar pensamiento adaptativo: ${state.projectAdjustment}
        
        Manchita otorga la insignia "Las llaves de la ciudad" (+10 Mofids conceptuales).
        Los habitantes del pueblo se despiden con respeto, el camino hacia la frontera se abre.
        
        Reflexiona sobre cómo las restricciones pueden convertirse en oportunidades creativas.
        El camino hacia el Capítulo 9 está despejado.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        helperName: state.acceptedHelper.name,
        condition: state.acceptedHelper.condition,
        adjustment: state.projectAdjustment,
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
    .addNode('askToRollDice', askToRollDice)
    .addNode('rollDiceAndPresentHelper', rollDiceAndPresentHelper)
    .addNode('getPlayerDecision', getPlayerDecision, {
      ends: ['askToRollDice', 'explainProjectAdjustment'],
    })
    .addNode('explainProjectAdjustment', explainProjectAdjustment)
    .addNode('getProjectAdjustment', getProjectAdjustment, {
      ends: ['explainProjectAdjustment', 'finishChapter'],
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
    .addEdge('chapterIntro', 'askToRollDice')
    .addEdge('askToRollDice', 'rollDiceAndPresentHelper')
    .addEdge('rollDiceAndPresentHelper', 'getPlayerDecision')
    .addEdge('explainProjectAdjustment', 'getProjectAdjustment')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
