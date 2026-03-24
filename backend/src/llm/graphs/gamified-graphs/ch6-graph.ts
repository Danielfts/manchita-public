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
import { StateAnnotation, StateType } from './graph-state';
import { SystemMessagePrompt } from './system-prompt';
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 6: El Pantano de la Inacción: Prepararse para seguir

Objetivo: Invitar al estudiante a reconocer y enfrentar momentos de estancamiento en su proyecto. A través de decisiones estratégicas y preparación adecuada, se busca que el estudiante recupere el ritmo y retome el avance hacia nuevos territorios del proceso de grado.

Narrativa de Viaje:  
En la travesía, el estudiante llega a un pantano espeso y cenagoso. No hay tormenta ni riesgo inminente, pero todo está detenido. El terreno es húmedo, lodoso, y cada paso sin preparación se hunde más.
Este pantano representa el momento donde el proyecto se ha estancado: dudas sin resolver, tareas sin iniciar, objetivos difusos. Avanzar directamente puede ser peligroso si no se cuenta con el equipo adecuado: unas buenas botas conceptuales, un machete que abra camino entre ideas densas, y un mapa claro de salida.
Para serte sincero, en este pantano se quedan las personas que 1. No tienen claro el tema en el que son buenos y abordan temas que no dominan, esto los lleva a estar hundidos en el barro uno o dos semestres y hemos tenido que traer el equipo de rescate para sacarlos. 2. Los indecisos que cambian de tema, están dando patadas a todos lados sin avanzar. 3. Quienes no hacen sus trabajos, como ir a las comunidades, hacer entrevistas, buscar opciones de diplomado, buscar bibliografía y leerla, es obvio que sin equipo no hay avance.
Existe otra opción: bordear el pantano. Es una ruta más larga, que evita enfrentar directamente el problema, pero también puede hacer perder tiempo valioso si no se justifica bien.
Este tramo no mide resultados perfectos, sino la capacidad del viajero para prepararse, reconocer bloqueos y diseñar estrategias realistas para superarlos.
`;

const manchitaTip = `Una buena pregunta orientadora o premisa define el rumbo de todo el proyecto. Revisa si está formulada con claridad, si se puede investigar o diseñar en el tiempo disponible y si responde a una necesidad real.`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch6JournalSchema = z.object({
  swampIdentification: z
    .string()
    .describe('Resumen de la identificación del pantano por el estudiante'),
  swampStrategy: z
    .string()
    .describe(
      'Resumen de la estrategia planteada para atravesar o rodear el pantano',
    ),
});

export function chapter6GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch6JournalSchema,
    6,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // ─── Node: chapterIntro ────────────────────────────────────────────
  // Narrates arrival at the swamp and sets the tone.
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Introduce el usuario {nickname} al pantano al que acaban de llegar.
          Puedes decirle algo similar a este guión: 

        # Guion

        {nickname}, siento que cada vez es más dificil moverme. ¿Sientes lo mismo? Tal vez no estamos avanzando en tu proyecto de grado al ritmo que deberíamos. ¡Todo se siente muy espeso! Espera... ¡Ya se donde estamos! ¡Es el terrible pantano de la inacción!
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

  // ─── Node: askToIdentifySwamp ──────────────────────────────────────
  // Asks the student to identify their own stagnation: what's stuck,
  // what obstacles they face, and whether they've worked in their area.
  const askToIdentifySwamp = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Ahora que el usuario sabe dónde están, necesitas ayudarlo a reconocer
        su propio pantano. Hazle las siguientes preguntas de forma narrativa,
        como si estuvieras evaluando el terreno juntos:

        1. ¿Ya has trabajado en el área de diseño de tu propuesta de trabajo 
           de grado? ¿Sientes que dominas el tema que elegiste?
        2. ¿Qué crees que sea lo más complejo o difícil de tu propuesta?
        3. ¿Qué tareas o decisiones de tu proyecto han quedado en pausa 
           o sin avanzar?
        4. ¿Qué obstáculos te están afectando? (pueden ser internos como 
           procrastinación o dudas, o externos como falta de recursos o tiempo)

        Hazlo de forma conversacional. Usa la metáfora del pantano: cada 
        pregunta es como revisar qué tan hundido está el viajero y por qué.
        No le des las respuestas. Pídele que sea sincero.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateSwampIdentification ────────────────────────
  const validateSwampIdentification = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador académico. Determina si el mensaje del usuario 
      identifica de forma satisfactoria su situación de estancamiento en 
      el proyecto de grado. Para ser satisfactorio, el mensaje debe incluir 
      al menos:
      - Alguna mención de su situación actual con el proyecto (qué ha hecho 
        o dejado de hacer).
      - Al menos un obstáculo, dificultad o tarea pendiente identificada.

      No necesita ser exhaustivo ni perfecto, pero debe ser un intento 
      genuino de reflexión, no una respuesta vacía, evasiva o sin sentido.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(
            `true si el usuario identifica al menos parcialmente su 
            situación y algún obstáculo. false si la respuesta es vacía, 
            evasiva o no aborda el tema.`,
          ),
        }),
      ),
    );
    const result = await chain.invoke({ message });
    return result.satisfactory;
  };

  // ─── Node: getSwampIdentification (interrupt) ─────────────────────
  // LOOP 1: loops back to askToIdentifySwamp if unsatisfactory.
  // On unsatisfactory answers, Manchita gives a tip before looping.
  const getSwampIdentification = async (state: StateType) => {
    const userMessage: string = interrupt(
      'Wait for user to identify their swamp',
    );
    const satisfactory = await validateSwampIdentification(userMessage);
    if (satisfactory) {
      return new Command({
        goto: 'askForStrategy',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    // Give a tip on unsatisfactory answer before looping back
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La respuesta del usuario no fue suficiente para identificar su 
          situación de estancamiento. Antes de volver a pedirle que lo intente,
          dale un tip de forma cálida. Dile algo como: "¡Hey! Te voy a dar un 
          consejo de viajera experimentada:" y luego comparte este tip adaptado 
          a la situación: "${manchitaTip}". Después motívalo a intentarlo de 
          nuevo con más detalle.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askToIdentifySwamp',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askForStrategy ──────────────────────────────────────────
  // Presents two options (traverse or go around) and asks the user to
  // pick one and design a plan with tools/actions.
  const askForStrategy = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario ya ha identificado su pantano. Ahora debe elegir una 
        estrategia para superarlo. Preséntale las dos opciones de forma 
        narrativa:

        **Opción A: Atravesar el pantano.** 
        Diseñar un plan intensivo y directo para enfrentar el estancamiento 
        de frente. Esto implica definir acciones concretas, buscar apoyos 
        específicos y comprometerse con un cronograma ajustado.

        **Opción B: Bordear el pantano.**
        Modificar o ajustar temporalmente la ruta del proyecto para avanzar 
        desde otro flanco. Puede significar replantear un aspecto de la 
        propuesta, cambiar de enfoque parcialmente, o abordar una parte 
        diferente del proyecto mientras se resuelve el bloqueo principal.

        Además, dile que para cualquier opción necesita elegir sus 
        "herramientas de equipamiento" (al menos dos):
        - Gestión del tiempo (reorganizar cronograma, establecer plazos).
        - Tutoría específica (buscar orientación de un profesor o experto).
        - Redefinición de cronograma (ajustar metas y entregables).
        - Espacio de revisión personal (reflexión, descanso estratégico).

        Pídele que:
        1. Elija la opción A o B y explique por qué.
        2. Seleccione al menos dos herramientas y describa cómo las usaría.
        3. Describa brevemente su plan de acción concreto.
        
        Si el usuario ya intentó responder pero su respuesta fue insuficiente,
        ayúdale indicándole qué le faltó.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateStrategy ───────────────────────────────────
  const validateStrategy = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Eres un evaluador académico. Evalúa si el mensaje del usuario cumple 
      con los criterios mínimos para un plan de superación del estancamiento:

      1. **Elección de estrategia**: El usuario indica si quiere atravesar 
         el pantano directamente (plan intensivo) o bordearlo (ajustar ruta).
      2. **Herramientas**: Menciona al menos una herramienta o recurso que 
         usará (gestión del tiempo, tutoría, redefinición de cronograma, 
         revisión personal, u otra herramienta válida).
      3. **Plan de acción**: Describe al menos una acción concreta que 
         tomará para avanzar.

      No se requiere perfección, pero los tres elementos deben estar 
      presentes al menos de forma básica. Una respuesta genérica como 
      "voy a avanzar" sin ningún detalle NO es satisfactoria.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          satisfactory: z.boolean().describe(
            `true si el usuario cumple con los tres criterios (elección, 
            herramientas y plan). false de lo contrario.`,
          ),
        }),
      ),
    );
    const result = await chain.invoke({ message });
    return result.satisfactory;
  };

  // ─── Node: getStrategy (interrupt) ─────────────────────────────────
  // LOOP 2: loops back to askForStrategy if unsatisfactory.
  // On unsatisfactory answers, Manchita gives a tip before looping.
  const getStrategy = async (state: StateType) => {
    const userMessage: string = interrupt('Wait for user strategy');
    const satisfactory = await validateStrategy(userMessage);
    if (satisfactory) {
      return new Command({
        goto: 'finishChapter',
        update: { messages: [new HumanMessage(userMessage)] },
      });
    }
    // Give a tip on unsatisfactory answer before looping back
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La respuesta del usuario no fue suficiente como plan de acción.
          Antes de volver a pedirle que lo intente, dale un consejo de forma
          cálida. Dile algo como: "¡Ey, parcero! Te voy a dar un tip de 
          viajera experimentada:" y luego adapta este consejo a su situación: 
          "El pantano no tiene manos, pero te atrapa. A veces lo más difícil 
          no es avanzar, sino decidir cómo moverse sin hundirse más. Si te 
          preparas, puedes cruzarlo. Si lo rodeas, hazlo con intención, sin 
          pausa y sin miedo. Si te estancas, no ignores el bloqueo. 
          Reconócelo, define cuál es el obstáculo y planifica cómo abordarlo. 
          Los trabajos de grado más sólidos son los que se enfrentan a sí 
          mismos y se reorganizan a tiempo." Después motívalo a intentarlo 
          de nuevo con más detalle sobre su plan.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askForStrategy',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: finishChapter ───────────────────────────────────────────
  // Summarizes the student's swamp experience, strategy, tools and plan.
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El usuario ha completado exitosamente este capítulo. Ha identificado 
        su situación de estancamiento, ha elegido una estrategia (atravesar o 
        bordear el pantano), ha seleccionado herramientas y ha diseñado un 
        plan de acción.

        Haz un resumen narrativo de lo que el usuario logró:
        1. Recuérdale qué obstáculos o bloqueos identificó.
        2. Menciona la estrategia que eligió (atravesar o bordear) y por qué.
        3. Destaca las herramientas que seleccionó y el plan que diseñó.
        4. Narra el desenlace: el usuario logró cruzar (o bordear) el pantano.
           Si su plan fue especialmente sólido y detallado, describe cómo 
           encontró una tirolesa que le permitió pasar limpio sobre el barro. 
           Si fue un plan básico pero válido, describe cómo cruzó embarrado 
           pero firme, y al llegar al otro lado encontró un río para lavarse.

        Felicítalo con entusiasmo. Reconócelo como alguien que no se dejó 
        hundir por el pantano. Motívalo a seguir adelante en la aventura.
        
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
    .addNode('askToIdentifySwamp', askToIdentifySwamp)
    .addNode('getSwampIdentification', getSwampIdentification, {
      ends: ['askForStrategy', 'askToIdentifySwamp'],
    })
    .addNode('askForStrategy', askForStrategy)
    .addNode('getStrategy', getStrategy, {
      ends: ['finishChapter', 'askForStrategy'],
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
    .addEdge('chapterIntro', 'askToIdentifySwamp')
    .addEdge('askToIdentifySwamp', 'getSwampIdentification')
    .addEdge('askForStrategy', 'getStrategy')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
