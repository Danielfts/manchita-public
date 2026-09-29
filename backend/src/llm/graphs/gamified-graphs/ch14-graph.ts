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
import { dossierMessages, fact, isMissing } from './dossier-message';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { StateAnnotation, StateType } from './graph-state';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt, VoiceContract } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 4 de Thesina: Bosque de Rumbo

Objetivo: Ayudar al estudiante a definir los objetivos generales y específicos del proyecto de grado, asegurando que estén alineados con la problemática planteada y sean coherentes con un enfoque de diseño gráfico.

El lugar:
Un bosque denso y profundo. Hay muchos caminos posibles, pero solo algunos llegan al lugar correcto. Los árboles están marcados con símbolos, palabras como "analizar", "proponer", "diseñar", "evaluar". El bosque se recorre con una brújula de metal pulido.
Aquí ya no basta con saber qué problema se enfrenta: hay que decir cómo se va a resolver. Cada objetivo trazado es un paso más claro en el mapa, y vale lo que se va a hacer desde el diseño gráfico, no lo que suena bonito. Aquí muchos se desorientan; la brújula es la propia problemática.
`;

const manchitaTips = [
  'Los objetivos no son deseos. Son acciones concretas que vas a ejecutar. Si no puedes medirlos, no sirven.',
  'Cada objetivo específico debe responder a una parte del problema. Si no hay relación clara, estás caminando en círculos.',
  'Evita verbos abstractos: enfócate en lo que vas a analizar, diseñar, probar o comunicar desde el diseño gráfico.',
];

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt + VoiceContract,
);

const ch14JournalSchema = z.object({
  generalObjective: z
    .string()
    .describe(
      'Objetivo general del proyecto, tal como quedó formulado por el estudiante',
    ),
  specificObjectives: z
    .string()
    .describe(
      'Lista de los objetivos específicos formulados por el estudiante, entre dos y cuatro',
    ),
  objectivesObservation: z
    .string()
    .describe(
      'Observación de Manchita Explora sobre la claridad y pertinencia de los objetivos',
    ),
});

export function chapter14GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch14JournalSchema,
    14,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);

  // ─── Node: chapterIntro ──────────────────────────────────────────────
  // The compass in this chapter is literally the student's own problem
  // statement, so it is read back verbatim.
  const chapterIntro = async (state: StateType) => {
    const problemMissing = isMissing(state, 'problema');
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      [
        'system',
        `Acabas de entrar con {nickname} al Bosque de Rumbo. Descríbele lo que
        ven: árboles densos, muchos caminos, símbolos tallados con las palabras
        "analizar", "proponer", "diseñar", "evaluar". Saca delante de él tu
        brújula de metal pulido.

        ${
          problemMissing
            ? `No tienes registrada su problemática. No la inventes: pídele que
               te la recuerde en una frase antes de trazar objetivos, porque sin
               ella la brújula no marca nada.`
            : `Léele su problemática registrada, textual, y dile que esa es la
               brújula: cada objetivo tendrá que apuntar hacia ella.`
        }

        Cierra anunciando que van a trazar el objetivo general. No pidas todavía
        el objetivo.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: askGeneralObjective ───────────────────────────────────────
  const askGeneralObjective = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Pídele que redacte su objetivo general usando esta estructura:

        "Desarrollar una propuesta de diseño gráfico para [acción] en
        [contexto], con el fin de [impacto esperado]."

        Explícale que el verbo inicial tiene que nombrar algo que él va a hacer
        desde el diseño, no un efecto que espera en otros. Advierte que verbos
        como "concienciar", "sensibilizar" o "generar impacto" describen
        resultados deseados, no acciones ejecutables.

        Si ya intentó y su objetivo fue insuficiente, dile exactamente qué
        falló.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateGeneralObjective = async (message: string, problem: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa el objetivo general de un trabajo de grado en diseño gráfico.

      Problemática del estudiante: {problem}
      Objetivo propuesto: {message}

      Evalúa:
      - hasDesignAction: empieza con una acción concreta y ejecutable desde el
        diseño gráfico (desarrollar, diseñar, construir, analizar, documentar...).
      - hasContext: nombra un contexto, lugar o población.
      - hasPurpose: declara el impacto o fin esperado.
      - isVague: true si el objetivo se apoya en verbos abstractos como
        concienciar, sensibilizar, visibilizar, promover o generar impacto SIN
        nombrar qué se va a diseñar para lograrlo.
      - answersProblem: el objetivo apunta a la problemática indicada. Si la
        problemática dice "(sin registro)", marca true.

      isValid es true si hasDesignAction, hasContext y hasPurpose son true,
      isVague es false y answersProblem es true.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          hasDesignAction: z.boolean(),
          hasContext: z.boolean(),
          hasPurpose: z.boolean(),
          isVague: z.boolean(),
          answersProblem: z.boolean(),
          isValid: z.boolean(),
          objective: z
            .string()
            .nullable()
            .describe('El objetivo tal como quedó'),
          feedback: z
            .string()
            .describe('Qué falta o qué está mal; vacío si es válido'),
        }),
      ),
    );
    return chain.invoke({ message, problem });
  };

  // ─── Node: getGeneralObjective (interrupt) ───────────────────────────
  const getGeneralObjective = async (state: StateType) => {
    const userMessage: string = interrupt('Objetivo general');
    const result = await validateGeneralObjective(
      userMessage,
      fact(state, 'problema') || '(sin registro)',
    );
    if (result.isValid) {
      return new Command({
        goto: 'askSpecificObjectives',
        update: {
          messages: [new HumanMessage(userMessage)],
          generalObjective: result.objective ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El objetivo general todavía no sirve: "${result.feedback}".
          ${
            result.isVague
              ? `Interrúmpelo con la frase del bosque: "Eso suena bien… pero es humo. ¿Cómo lo vas a hacer? ¿Qué vas a diseñar para lograrlo?" y dale un ejemplo de reformulación concreta a partir de su propio objetivo. `
              : ''
          }Comparte este consejo adaptado a su caso: "${manchitaTips[2]}" y
          pídele que lo reformule con la estructura.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askGeneralObjective',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askSpecificObjectives ─────────────────────────────────────
  const askSpecificObjectives = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Pídele entre dos y cuatro objetivos específicos. Preséntale los cuatro
        árboles marcados del bosque como orientación:

        - **Comprender**: análisis del contexto, del usuario, de referentes.
        - **Diseñar**: prototipos, piezas, identidad visual, sistemas gráficos.
        - **Validar**: pruebas, observaciones, entrevistas.
        - **Comunicar**: presentación final, entrega, exposición.

        Exígele dos cosas: que al menos uno sea de **Diseñar**, porque sin eso
        no hay trabajo de grado en diseño gráfico, y que cada objetivo pueda
        medirse u observarse al terminarlo.

        Si ya intentó y le faltó algo, dile exactamente qué.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateSpecificObjectives = async (
    message: string,
    generalObjective: string,
  ) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa los objetivos específicos de un trabajo de grado en diseño gráfico.

      Objetivo general: {generalObjective}
      Objetivos específicos propuestos: {message}

      Evalúa:
      - count: cuántos objetivos específicos distintos propuso.
      - allMeasurable: todos describen acciones observables o medibles, no
        deseos ni estados.
      - hasDesignObjective: al menos uno consiste en diseñar, prototipar o
        producir algo gráfico.
      - coversTwoVerbs: cubren al menos dos de las cuatro familias
        (comprender, diseñar, validar, comunicar).
      - alignedWithGeneral: cada uno contribuye al objetivo general.

      isValid es true si count está entre 2 y 4, allMeasurable,
      hasDesignObjective, coversTwoVerbs y alignedWithGeneral son todos true.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          count: z.number(),
          allMeasurable: z.boolean(),
          hasDesignObjective: z.boolean(),
          coversTwoVerbs: z.boolean(),
          alignedWithGeneral: z.boolean(),
          isValid: z.boolean(),
          objectives: z
            .string()
            .nullable()
            .describe('Los objetivos específicos tal como quedaron'),
          feedback: z
            .string()
            .describe('Qué falta o qué está mal; vacío si es válido'),
        }),
      ),
    );
    return chain.invoke({ message, generalObjective });
  };

  // ─── Node: getSpecificObjectives (interrupt) ─────────────────────────
  const getSpecificObjectives = async (state: StateType) => {
    const userMessage: string = interrupt('Objetivos específicos');
    const result = await validateSpecificObjectives(
      userMessage,
      state.generalObjective || '(sin registro)',
    );
    if (result.isValid) {
      return new Command({
        goto: 'manchitaObservation',
        update: {
          messages: [new HumanMessage(userMessage)],
          specificObjectives: result.objectives ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `Los objetivos específicos todavía no están: "${result.feedback}".
          ${
            result.hasDesignObjective
              ? ''
              : 'Insiste en que falta un objetivo de diseñar algo: sin una pieza o un sistema gráfico por producir, esto no es un trabajo de grado en diseño. '
          }Comparte este consejo: "${manchitaTips[1]}" y pídele que los
          reformule.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askSpecificObjectives',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: manchitaObservation ───────────────────────────────────────
  // The Bitácora for this chapter explicitly requires Manchita's own
  // observation, so it has to be a real turn rather than something the journal
  // extractor invents after the fact.
  const manchitaObservation = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Da tu observación sobre el conjunto de objetivos que trazó el viajero.
        Sé concreto y honesto:

        1. Di qué quedó sólido y por qué.
        2. Señala el objetivo más débil y qué le convendría afinar, aunque el
           conjunto ya sea aceptable.
        3. Verifica en voz alta que cada objetivo específico responde a una
           parte de su problemática, nombrando la relación.

        Esta observación quedará escrita en su bitácora, así que dila como algo
        que él pueda releer y usar.`,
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
        `Ya encontró su rumbo en el bosque. Cierra el capítulo hablándole
        directamente:

        1. Repite el objetivo general y los específicos, escritos completos.
        2. Cuéntale cómo el bosque se abre y el camino se vuelve legible.
        3. Entrégale la insignia **Arquitecto del Rumbo** y sus Mofids.
        4. Anuncia la siguiente zona: el Reto Relámpago, una fogata donde va a
           sacudir la mente y generar ideas sin juzgarlas.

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
    .addNode('askGeneralObjective', askGeneralObjective)
    .addNode('getGeneralObjective', getGeneralObjective, {
      ends: ['askSpecificObjectives', 'askGeneralObjective'],
    })
    .addNode('askSpecificObjectives', askSpecificObjectives)
    .addNode('getSpecificObjectives', getSpecificObjectives, {
      ends: ['manchitaObservation', 'askSpecificObjectives'],
    })
    .addNode('manchitaObservation', manchitaObservation)
    .addNode('finishChapter', finishChapter)
    .addNode('extractJournalEntry', extractJournalEntry)
    .addNode('askReadyToContinue', askReadyToContinue)
    .addNode('awaitContinueConfirmation', awaitContinueConfirmation, {
      ends: ['reassureAndWait', 'end_node'],
    })
    .addNode('reassureAndWait', reassureAndWait)
    .addNode('end_node', end_node)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'askGeneralObjective')
    .addEdge('askGeneralObjective', 'getGeneralObjective')
    .addEdge('askSpecificObjectives', 'getSpecificObjectives')
    .addEdge('manchitaObservation', 'finishChapter')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
