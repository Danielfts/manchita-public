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
Nombre del capítulo: Capítulo 10: Paso Fronterizo: Control del Proyecto

Insignia requerida: 🎓 Ensayista maestro.

Objetivo: Preparar al estudiante para defender su propuesta de trabajo de grado ante tutores o jurados, poniendo a prueba la solidez de su formulación, claridad metodológica y pertinencia conceptual.

Narrativa de Viaje: El explorador ha llegado al Paso Fronterizo del Valle Alto, una puerta resguardada por los guardianes del conocimiento, seres sabios y atentos que no permiten el cruce a cualquiera.

Aquí no basta con haber recorrido el camino: hay que demostrar que se entiende el mapa, que se ha tomado nota de cada decisión y que se puede explicar con claridad por qué se quiere entrar a ese nuevo territorio. Los guardianes hacen preguntas directas, revisan el equipo conceptual y piden argumentos firmes. El paso no se gana por simpatía, sino por preparación.

Cierre de la Narrativa: ¡Lo lograste, explorador! Has llegado al final de esta primera gran etapa. Atravesaste valles de duda, sorteaste pantanos de inacción y defendiste tu proyecto frente a los guardianes del conocimiento. Del otro lado de esta frontera se extiende un nuevo territorio: más exigente y profundo. Bienvenido al territorio del propósito específico.
`;

const manchitaTips = [
  'La clave de una buena defensa no está en tener todas las respuestas perfectas, sino en demostrar que comprendes profundamente tu proyecto y puedes argumentar cada decisión.',
  'Los guardianes no buscan destruir tu propuesta, sino asegurar que estés preparado para el territorio que viene. Sus preguntas son un regalo: te ayudan a fortalecer lo que aún está débil.',
  'Un buen proyecto debe resistir el cuestionamiento crítico. Si una pregunta tambalea toda tu propuesta, es señal de que necesita cimientos más sólidos.',
];

// Guardian questions for project defense
const guardianQuestions = [
  {
    question:
      '¿Cuál es la relevancia real de tu tema? ¿Por qué es importante que alguien invierta tiempo en leer tu trabajo?',
    focus: 'relevancia',
    expectation:
      'Debe justificar el valor social, académico o práctico de su investigación',
  },
  {
    question:
      '¿Qué harás si tu muestra no responde como esperas? ¿Cuál es tu plan de contingencia metodológica?',
    focus: 'adaptabilidad',
    expectation: 'Debe mostrar flexibilidad metodológica y capacidad de ajuste',
  },
  {
    question:
      '¿Qué marco teórico sustenta tu enfoque? ¿Sobre qué hombros de gigantes te apoyas?',
    focus: 'teoría',
    expectation:
      'Debe demostrar conocimiento de referentes teóricos relevantes',
  },
  {
    question:
      '¿Cómo vas a asegurar que tus resultados sean confiables y no solo opiniones personales?',
    focus: 'rigor',
    expectation:
      'Debe explicar criterios de validez y confiabilidad metodológica',
  },
  {
    question:
      '¿Quién se beneficiará específicamente de tu trabajo y cómo lo sabrás?',
    focus: 'impacto',
    expectation:
      'Debe identificar beneficiarios concretos y métricas de impacto',
  },
  {
    question:
      '¿Qué te hace pensar que en el tiempo disponible podrás lograr lo que propones?',
    focus: 'viabilidad',
    expectation: 'Debe demostrar realismo temporal y de recursos',
  },
  {
    question: '¿Cómo vas a lidiar con los aspectos éticos de tu investigación?',
    focus: 'ética',
    expectation:
      'Debe mostrar conciencia sobre implicaciones éticas del trabajo',
  },
];

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch10JournalSchema = z.object({
  guardianQuestionsAndAnswers: z
    .string()
    .describe(
      'Preguntas realizadas por manchita (guardianes) y respuestas planteadas por el estudiante',
    ),
});

export function chapter10GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch10JournalSchema,
    10,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  // Validation functions
  const validateProposalPresentation = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha presentado una propuesta completa de trabajo de grado.
      Debe incluir: tema y problemática, modalidad y objetivos, pregunta o premisa, metodología e impacto previsto.
      
      Presentación del usuario: {message}
      
      Responde true si la presentación es completa y clara, false si faltan elementos clave.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean(),
          presentation: z.string().nullable(),
          missingElements: z.string().nullable(),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  const validateGuardianResponse = async (message: string, question: any) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha respondido adecuadamente a la pregunta del guardián del conocimiento.
      La respuesta debe ser detallada, argumentada y demostrar comprensión profunda.
      NO se admiten respuestas de una sola palabra o frases muy generales.
      
      Pregunta del guardián: {question}
      Enfoque esperado: {expectation}
      Respuesta del usuario: {message}
      
      Responde true si la respuesta es sólida y argumentada, false si necesita más desarrollo.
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
      question: question.question,
      expectation: question.expectation,
    });
  };

  const validateFinalPreparation = async (
    message: string,
    responses: string[],
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el usuario ha demostrado preparación suficiente para obtener el pase de frontera.
      Considera la consistencia general, capacidad argumentativa y solidez del proyecto.
      
      Respuestas a preguntas de guardianes: {responses}
      Reflexión final del usuario: {message}
      
      Responde true si merece el pase de frontera, false si necesita más preparación.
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
        `Manchita presenta al usuario ${state.userNickname || state.username} el majestuoso Paso Fronterizo del Valle Alto.
        
        Describe la atmósfera solemne: una puerta antigua resguardada por los guardianes del conocimiento,
        seres sabios que evalúan a cada viajero antes de permitir el paso al nuevo territorio.
        
        Explica que aquí no basta con haber recorrido el camino: debe demostrar que entiende su mapa,
        que puede explicar cada decisión y que está verdaderamente preparado para cruzar la frontera.
        
        Menciona que los guardianes harán preguntas directas y revisarán su equipo conceptual.
        El paso se gana por preparación, no por simpatía.
        
        Mantén un tono ceremonial pero alentador: este es el momento culminante de su preparación.`,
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

  const askForProposalPresentation = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita, ahora actuando como la mediadora ante los guardianes, explica al usuario
        que debe presentar su propuesta de trabajo de grado de manera completa y estructurada.
        
        Pide específicamente que incluya:
        1. Tema y problemática identificada
        2. Modalidad de trabajo y objetivos
        3. Pregunta orientadora o premisa de diseño
        4. Metodología elegida y justificación
        5. Impacto previsto y beneficiarios
        
        Enfatiza que esta presentación debe ser clara y completa, ya que los guardianes
        la usarán como base para sus preguntas posteriores.
        
        Mantén un tono profesional pero de apoyo.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const getProposalPresentation = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando presentación completa de la propuesta',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateProposalPresentation(userMessage);

    if (!validation.isValid) {
      // Give Manchita tip about presentation preparation
      const presentationTip = manchitaTips[0]; // First tip about defense preparation
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `La presentación del usuario está incompleta. Dale un consejo cálido. 
            Dile algo como: "¡Oye! Te voy a dar un tip importante:" y luego 
            comparte este consejo: "${presentationTip}". 
            Ayúdalo a entender qué elementos específicos faltan en su presentación: ${validation.missingElements}`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'askForProposalPresentation',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'presentFirstGuardianQuestion',
      update: {
        messages: [humanMessage],
        proposalPresentation: validation.presentation,
        questionIndex: 0,
        guardianResponses: [],
      },
    });
  };

  const presentGuardianQuestion = async (state: StateType) => {
    const currentQuestion = guardianQuestions[state.questionIndex || 0];

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Uno de los guardianes del conocimiento se adelanta y formula su pregunta con autoridad:
        
        "${currentQuestion.question}"
        
        Presenta esta pregunta de manera solemne y directa. Explica que el guardián espera
        una respuesta detallada y argumentada - no se admiten respuestas de una sola palabra
        o frases generales.
        
        Enfoque que evalúa: ${currentQuestion.focus}
        
        Mantén la tensión ceremonial del momento, pero sin ser intimidante.
        Es una prueba justa de preparación académica.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        questionIndex: state.questionIndex,
      },
      { tags: [RESPONSE_NODE] },
    );
    return {
      messages: [response],
      currentQuestion: currentQuestion,
    };
  };

  const getGuardianResponse = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando respuesta a la pregunta del guardián',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateGuardianResponse(
      userMessage,
      state.currentQuestion,
    );

    if (!validation.isValid) {
      // Give Manchita tip about guardian questions
      const guardianTip = pickRandom(manchitaTips)!;
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `La respuesta del usuario no es suficientemente sólida para los guardianes. Dale un consejo comprensivo. 
            Dile algo como: "¡Hey! Te voy a dar un consejo de viajera experimentada:" y luego 
            comparte este consejo: "${guardianTip}". 
            Ayúdalo a entender que necesita argumentar más profundamente su respuesta.`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'presentGuardianQuestion',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    const updatedResponses = [
      ...(state.guardianResponses || []),
      validation.response,
    ];
    const nextIndex = (state.questionIndex || 0) + 1;

    // Present 5 questions total (adjustable)
    if (nextIndex < 5 && nextIndex < guardianQuestions.length) {
      // Move to next question
      return new Command({
        goto: 'presentGuardianQuestion',
        update: {
          messages: [humanMessage],
          questionIndex: nextIndex,
          guardianResponses: updatedResponses,
        },
      });
    } else {
      // All questions completed, move to final evaluation
      return new Command({
        goto: 'finalEvaluationNode',
        update: {
          messages: [humanMessage],
          guardianResponses: updatedResponses,
        },
      });
    }
  };

  const finalEvaluation = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Los guardianes del conocimiento se retiran a deliberar.
        
        Manchita felicita al usuario por haber respondido a todas las preguntas de los guardianes:
        - Ha presentado su propuesta completa
        - Ha enfrentado ${(state.guardianResponses || []).length} preguntas desafiantes
        - Ha demostrado capacidad argumentativa
        
        Ahora pide una reflexión final: ¿Cómo evalúa su preparación después de esta defensa?
        ¿Se siente listo para cruzar la frontera hacia el territorio del trabajo de grado real?
        
        Explica que los guardianes están evaluando la consistencia de sus respuestas
        y la solidez de su preparación académica.`,
      ],
    ]);
    const response = await prompt
      .pipe(llm)
      .invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const getFinalReflection = async (state: StateType) => {
    const userMessage = interrupt(
      'Esperando reflexión final sobre la preparación',
    );
    const humanMessage = new HumanMessage(userMessage);

    const validation = await validateFinalPreparation(
      userMessage,
      state.guardianResponses || [],
    );

    if (!validation.isReady) {
      // Give final Manchita tip about preparation
      const finalTip = manchitaTips[2]; // The project resilience tip
      const tipResponse = await llm.invoke(
        [
          ChapterSystemMessage,
          ...state.messages,
          humanMessage,
          new SystemMessage(
            `Los guardianes detectan que el usuario aún necesita fortalecer su preparación. Dale un consejo final comprensivo. 
            Dile algo como: "¡Oye! Los guardianes me han pedido que te dé un último consejo:" y luego 
            comparte este consejo: "${finalTip}". 
            Explica específicamente qué áreas debe reforzar: ${validation.recommendations}`,
          ),
        ],
        { tags: [RESPONSE_NODE] },
      );

      return new Command({
        goto: 'finalEvaluationNode',
        update: { messages: [humanMessage, tipResponse] },
      });
    }

    return new Command({
      goto: 'finishChapter',
      update: {
        messages: [humanMessage],
        finalEvaluation: validation.overallAssessment,
      },
    });
  };

  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `¡CELEBRACIÓN ÉPICA! El usuario ha obtenido el Pase de Frontera.
        
        Los guardianes del conocimiento aprueban su preparación:
        - Propuesta sólida presentada
        - ${(state.guardianResponses || []).length} preguntas respondidas con rigor
        - Consistencia argumentativa demostrada
        - Preparación académica validada
        
        Evaluación final: ${state.finalEvaluation}
        
        Manchita otorga el "Pase de Frontera" (+10 puntos finales).
        
        **CIERRE NARRATIVO ÉPICO:**
        "¡Lo lograste, explorador! Has llegado al final de esta primera gran etapa. 
        Atravesaste valles de duda, sorteaste pantanos de inacción y defendiste tu proyecto 
        frente a los guardianes del conocimiento. Del otro lado de esta frontera se extiende 
        un nuevo territorio: más exigente y profundo. Bienvenido al territorio del propósito específico."
        
        Termina con una reflexión inspiradora sobre el viaje completado y el territorio que se abre.`,
      ],
    ]);
    const response = await prompt.pipe(llm).invoke(
      {
        finalEvaluation: state.finalEvaluation,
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

  // Graph construction with guardian question flow
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForProposalPresentation', askForProposalPresentation)
    .addNode('getProposalPresentation', getProposalPresentation, {
      ends: ['askForProposalPresentation', 'presentFirstGuardianQuestion'],
    })
    .addNode('presentFirstGuardianQuestion', presentGuardianQuestion)
    .addNode('presentGuardianQuestion', presentGuardianQuestion)
    .addNode('getGuardianResponse', getGuardianResponse, {
      ends: ['presentGuardianQuestion', 'finalEvaluationNode'],
    })
    .addNode('finalEvaluationNode', finalEvaluation)
    .addNode('getFinalReflection', getFinalReflection, {
      ends: ['finalEvaluationNode', 'finishChapter'],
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
    .addEdge('chapterIntro', 'askForProposalPresentation')
    .addEdge('askForProposalPresentation', 'getProposalPresentation')
    .addEdge('presentFirstGuardianQuestion', 'getGuardianResponse')
    .addEdge('presentGuardianQuestion', 'getGuardianResponse')
    .addEdge('finalEvaluationNode', 'getFinalReflection')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
