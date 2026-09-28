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
import { dossierMessages } from './dossier-message';
import { StateAnnotation, StateType } from './graph-state';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';
import { createJournalExtractorNode } from './journal-extractor';
import { ExploraSystemMessagePrompt } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 1 de Thesina: Ingreso a Thesina

Objetivo: Dar contexto, establecer el propósito del nuevo tramo del viaje y presentar los elementos clave que acompañarán al estudiante: mapa general, bitácora digital, distinciones, y el nuevo rol de Manchita Explora.

Narrativa de Viaje:
El viajero ha cruzado la frontera. El aire es diferente. Una mezcla de niebla antigua y sol firme da la bienvenida a Thesina, una tierra que solo quienes han consolidado su horizonte temático pueden explorar.
En el Paso Fronterizo de Thesina, una antigua puerta de piedra marcada con los nombres y símbolos de quienes han pasado antes, Manchita Explora lo espera y le dice: "Bienvenido a Thesina. Aquí cada paso tiene un propósito, cada decisión deja rastro. Ya no estamos especulando: aquí se construye con intención. Este lugar está lleno de senderos invisibles, pero tú y yo ya sabemos cómo mirar más allá. Yo, Manchita Explora, seré tu guía... por un rato más."
Thesina tiene diez zonas por recorrer: el ingreso, el Cañón de Signos (tema), el Páramo de los Perdidos (problemática), el Bosque de Rumbo (objetivos), el Reto Relámpago (ideación), el Refugio de Campo (actividades), el Punto de Quiebre (viabilidad), el Templo de APAnac (fuentes y citación), la Sala del Tiempo (cronograma) y, al final, la Bitácora del Explorador (consolidación).
El trabajo se enfocará en proyectos de diseño que resuenan más en la investigación-creación, en la investigación básica, en proyectos de diseño personales y, en alguna medida, en proyectos de diplomados.
`;

const manchitaTips = [
  'No todos los que llegan aquí lo logran. Tú ya superaste las nieblas iniciales. Ahora toca construir sentido.',
  'Escoge tu rol con honestidad. No es un disfraz: es una forma de caminar.',
  'Thesina exige claridad, pero también coraje. A veces, para ver el camino, hay que atreverse a caminarlo.',
  'Un buen trabajo de grado empieza con una intención clara. Pregúntate por qué elegiste este camino y qué esperas lograr al final.',
  'Identificar tus fortalezas te ayuda a saber cómo abordar los próximos desafíos. ¿Eres bueno organizando, creando, analizando? Usa eso a tu favor.',
  'No te compares con otros. Cada proyecto tiene su ritmo. Lo importante es que entiendas bien tu punto de partida y tengas claro tu compromiso.',
];

const ChapterSystemMessage = new SystemMessage(
  ExploraSystemMessagePrompt + ChapterPrompt,
);

const ch11JournalSchema = z.object({
  explorerName: z
    .string()
    .describe(
      'Nombre de explorador con el que el estudiante quiere ser llamado en Thesina, ya sea confirmado o corregido respecto al que traía de Temadigra',
    ),
  projectPurpose: z
    .string()
    .describe(
      'Propósito personal que el estudiante le da a su trabajo de grado en esta etapa',
    ),
  personalStrengths: z
    .string()
    .describe(
      'Fortalezas que el estudiante siente haber desarrollado hasta ahora, idealmente tres',
    ),
  explorerRole: z
    .string()
    .describe(
      'Rol interno elegido para recorrer Thesina: Explorador Analítico, Explorador Creativo o Explorador Narrativo',
    ),
  entryEmotion: z
    .string()
    .describe(
      'Emoción principal del estudiante al entrar a Thesina, expresada en una palabra o una imagen',
    ),
});

export function chapter11GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch11JournalSchema,
    11,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);

  // ─── Node: chapterIntro ──────────────────────────────────────────────
  // Arrival at the stone gate. This is the moment the two stories join, so it
  // greets the traveller as someone already known, not as a newcomer.
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      [
        'system',
        `El viajero {nickname} acaba de cruzar la frontera y llega al Paso
        Fronterizo de Thesina. Dale la bienvenida.

        - Reconoce explícitamente que ya recorrieron Temadigra juntos. No lo
          trates como si se conocieran por primera vez.
        - Preséntate como Manchita Explora y describe el cambio de aire, la
          puerta de piedra y lo que Thesina exige.
        - Anticipa en una frase que aquí construirán el anteproyecto: tema,
          problema, objetivos, fuentes, cronograma.
        - Cierra diciendo que antes de caminar quieres confirmar quién llega.

        No hagas preguntas todavía. Solo la bienvenida.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { nickname: state.userNickname || state.username },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  // ─── Node: playbackProfile ───────────────────────────────────────────
  // Plays back what Temadigra recorded and asks the student to confirm or
  // amend it, rather than re-asking questions they already answered. Falls
  // back to asking fresh when there is no record — which is reachable via the
  // "complete all chapters" shortcut, and for games predating the journal.
  const playbackProfile = async (state: StateType) => {
    const hasRecord = Object.keys(state.dossierFacts ?? {}).length > 0;
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        hasRecord
          ? `Tienes el registro que el viajero dejó en Temadigra. Devuélveselo
             para que lo confirme o lo corrija:

             1. Repite con tus palabras el apodo, las habilidades en diseño y la
                motivación que quedaron registrados. Cítalos como algo que
                recuerdas del viaje juntos, no como un formulario.
             2. Pregúntale si eso sigue siendo cierto hoy o si algo cambió en el
                camino. Dile que puede corregir lo que quiera.
             3. Aclara que con lo que confirme abrirá su bitácora de Thesina.

             Sé breve. Una sola intervención.`
          : `No tienes registro previo de este viajero: su bitácora de Temadigra
             está vacía. No inventes nada sobre él.

             Explícale con naturalidad que quieres empezar por conocerlo y
             pídele en una sola intervención:
             1. El nombre de explorador con el que quiere que lo llames.
             2. Sus habilidades o fortalezas en diseño.
             3. Qué lo motiva a hacer este trabajo de grado.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Validator: validateProfile ──────────────────────────────────────
  // Confirming and amending are both success. This only rejects silence or
  // nonsense: chapter 11 is onboarding, and the script says finishing it is
  // enough to earn the Mofids.
  const validateProfile = async (message: string, hasRecord: boolean) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      El viajero acaba de responder a una revisión de su perfil de explorador.
      {context}

      Determina si su mensaje puede darse por válido y extrae lo que haya dicho.

      Es válido si confirma lo que se le mostró, si lo corrige, o si aporta la
      información pedida, aunque sea de forma breve. Solo es inválido si el
      mensaje está vacío, es incoherente, o no tiene ninguna relación con la
      pregunta.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z
            .boolean()
            .describe(
              'true si el mensaje confirma, corrige o aporta la información; false si está vacío, es incoherente o no responde',
            ),
          explorerName: z
            .string()
            .nullable()
            .describe(
              'Nombre o apodo con el que quiere ser llamado, si lo mencionó o corrigió; null si no',
            ),
          strengths: z
            .string()
            .nullable()
            .describe(
              'Habilidades o fortalezas mencionadas o corregidas; null si no mencionó ninguna',
            ),
        }),
      ),
    );
    return chain.invoke({
      message,
      context: hasRecord
        ? 'Se le mostró lo que había registrado antes y se le pidió confirmarlo o corregirlo.'
        : 'No había registro previo y se le pidió su nombre de explorador, sus habilidades y su motivación.',
    });
  };

  // ─── Node: getProfileConfirmation (interrupt) ────────────────────────
  const getProfileConfirmation = async (state: StateType) => {
    const userMessage: string = interrupt('Confirmación del perfil');
    const hasRecord = Object.keys(state.dossierFacts ?? {}).length > 0;
    const result = await validateProfile(userMessage, hasRecord);

    if (result.isValid) {
      return new Command({
        goto: 'presentMap',
        update: {
          messages: [new HumanMessage(userMessage)],
          // An amended name overrides the one carried from Temadigra.
          ...(result.explorerName ? { userNickname: result.explorerName } : {}),
          ...(result.strengths ? { personalStrengths: result.strengths } : {}),
        },
      });
    }

    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `La respuesta no permite confirmar quién llega a Thesina. Sin
          reprocharle nada, dile con calidez que necesitas algo más concreto,
          comparte este consejo adaptado a su situación: "${manchitaTips[1]}", y
          vuelve a pedirle que confirme o corrija su perfil.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'playbackProfile',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: presentMap ────────────────────────────────────────────────
  const presentMap = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Despliega ante el viajero el mapa general de Thesina. Descríbelo como
        un territorio con diez zonas y nómbralas en orden, explicando en pocas
        palabras qué se conquista en cada una:

        1. El Paso Fronterizo, donde están ahora: propósito y rol.
        2. El Cañón de Signos: el tema.
        3. El Páramo de los Perdidos: la problemática.
        4. El Bosque de Rumbo: los objetivos.
        5. El Reto Relámpago: las ideas.
        6. El Refugio de Campo: las actividades y los recursos.
        7. El Punto de Quiebre: la viabilidad real.
        8. El Templo de APAnac: las fuentes y la citación.
        9. La Sala del Tiempo: el cronograma.
        10. La Bitácora del Explorador: la propuesta consolidada.

        Hazlo como una descripción de mapa, no como una lista de tareas.
        Termina anunciando que antes de caminar necesitas dos cosas de él: su
        propósito y su forma de caminar. No preguntes todavía.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  // ─── Node: askProjectPurpose ─────────────────────────────────────────
  const askProjectPurpose = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Pídele al viajero que escriba el propósito personal de su proyecto para
        esta etapa: en una o dos frases, qué quiere comprender, transformar o
        visibilizar desde el diseño.

        Si en su registro ya hay una motivación de Temadigra, recuérdasela y
        pídele que la lleve un paso más allá: la motivación es por qué empezó,
        el propósito es a dónde quiere llegar.

        Si su respuesta anterior fue insuficiente, dile con precisión qué le
        faltó.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validatePurpose = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Evalúa si el mensaje expresa un propósito para un trabajo de grado en
      diseño gráfico.

      Es suficiente si dice, aunque sea brevemente, qué quiere lograr, cambiar,
      comprender o comunicar con su proyecto. No exijas precisión académica:
      este es el primer capítulo y el propósito se afinará más adelante.

      No es suficiente si está vacío, si solo dice "no sé" o "graduarme", o si
      no habla de su propio proyecto.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean().describe('true si expresa un propósito'),
          purpose: z
            .string()
            .nullable()
            .describe('El propósito expresado, resumido en una frase'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getProjectPurpose (interrupt) ─────────────────────────────
  const getProjectPurpose = async (state: StateType) => {
    const userMessage: string = interrupt('Propósito del proyecto');
    const result = await validatePurpose(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'askExplorerRole',
        update: {
          messages: [new HumanMessage(userMessage)],
          projectPurpose: result.purpose ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `El propósito que dio no alcanza a definir hacia dónde va. Dale este
          consejo adaptado a su caso: "${manchitaTips[3]}" y pídele que lo
          intente otra vez, con una o dos frases sobre qué quiere lograr.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askProjectPurpose',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askExplorerRole ───────────────────────────────────────────
  // The one genuinely new input of this chapter. It is carried forward to
  // every later chapter through carryOverData.
  const askExplorerRole = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...dossierMessages(state),
      ...state.messages,
      [
        'system',
        `Pídele que elija cómo quiere afrontar Thesina. Presenta los tres roles
        con su carácter, sin recomendarle ninguno:

        - Explorador Analítico: se centrará en la claridad y el rigor.
        - Explorador Creativo: dará más importancia a la innovación.
        - Explorador Narrativo: trabajará desde lo simbólico y comunicativo.

        Dile que el rol ajustará los consejos y referencias que le des en el
        resto del viaje, y que debe escogerlo con honestidad: no es un disfraz,
        es una forma de caminar. Si en su registro hay habilidades declaradas,
        menciónalas como algo a tener en cuenta, pero sin decidir por él.

        Pídele que elija uno y explique en una frase por qué.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateRole = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Determina cuál de los tres roles de explorador eligió el usuario.

      Los roles son: Analítico (claridad y rigor), Creativo (innovación) y
      Narrativo (lo simbólico y comunicativo).

      Acepta la elección aunque la exprese de forma indirecta ("el primero",
      "me va más lo creativo", "prefiero contar historias"). Si no se puede
      determinar con razonable certeza cuál eligió, o si no eligió ninguno,
      marca isValid como false.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z
            .boolean()
            .describe('true si se puede determinar el rol elegido'),
          role: z
            .enum([
              'Explorador Analítico',
              'Explorador Creativo',
              'Explorador Narrativo',
            ])
            .nullable()
            .describe('El rol elegido, normalizado; null si no está claro'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getExplorerRole (interrupt) ───────────────────────────────
  const getExplorerRole = async (state: StateType) => {
    const userMessage: string = interrupt('Rol de explorador');
    const result = await validateRole(userMessage);
    if (result.isValid && result.role) {
      return new Command({
        goto: 'askEntryEmotion',
        update: {
          messages: [new HumanMessage(userMessage)],
          explorerRole: result.role,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `No quedó claro qué rol eligió. Vuelve a nombrar los tres roles en una
          línea cada uno, comparte este consejo: "${manchitaTips[1]}", y pídele
          que escoja uno explícitamente.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askExplorerRole',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: askEntryEmotion ───────────────────────────────────────────
  const askEntryEmotion = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Reconoce el rol que eligió y dile, en una frase personalizada a ese
        rol, cómo lo acompañarás en Thesina.

        Después pídele lo último para abrir su bitácora: la emoción principal
        con la que entra a Thesina, en una palabra o en una imagen. Aclara que
        no hay respuesta correcta y que también vale el miedo o el cansancio.`,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke({}, { tags: [RESPONSE_NODE] });
    return { messages: [response] };
  };

  const validateEmotion = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Determina si el mensaje expresa una emoción, un estado de ánimo o una
      imagen que represente cómo se siente el usuario. Basta una palabra.
      Solo es inválido si está vacío o no tiene ninguna relación.

      Mensaje del usuario: {message}
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          isValid: z.boolean().describe('true si expresa una emoción o imagen'),
          emotion: z
            .string()
            .nullable()
            .describe('La emoción o imagen expresada'),
        }),
      ),
    );
    return chain.invoke({ message });
  };

  // ─── Node: getEntryEmotion (interrupt) ───────────────────────────────
  const getEntryEmotion = async (state: StateType) => {
    const userMessage: string = interrupt('Emoción de entrada');
    const result = await validateEmotion(userMessage);
    if (result.isValid) {
      return new Command({
        goto: 'finishChapter',
        update: {
          messages: [new HumanMessage(userMessage)],
          entryEmotion: result.emotion ?? userMessage,
        },
      });
    }
    const tipResponse = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new HumanMessage(userMessage),
        new SystemMessage(
          `No entendiste con qué emoción entra a Thesina. Pídeselo otra vez con
          ligereza, recordándole que basta una palabra o una imagen.`,
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return new Command({
      goto: 'askEntryEmotion',
      update: { messages: [new HumanMessage(userMessage), tipResponse] },
    });
  };

  // ─── Node: finishChapter ─────────────────────────────────────────────
  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `El viajero abrió su bitácora de Thesina. Cierra el capítulo:

        1. Resume lo que quedó asentado: su nombre de explorador, su propósito,
           sus fortalezas, el rol que eligió y la emoción con la que entra.
        2. Entrégale la insignia **Explorador del Propósito** y sus Mofids.
        3. Dale un mensaje motivacional personalizado según el rol que eligió.
        4. Anuncia que la siguiente zona es el Cañón de Signos, donde definirá
           el tema de su trabajo de grado.

        Felicítalo con entusiasmo. No le preguntes si quiere hacer algo más ni
        le ofrezcas opciones adicionales: el capítulo terminó.`,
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
    config.writer!({
      chapter_complete: true,
      journalData: state.journalData,
      // The role steers tone and references for the whole of Thesina, and the
      // nickname may have been amended here, so both are persisted for the
      // remaining chapters rather than re-derived from the journal each time.
      carryOverData: {
        ...(state.explorerRole ? { explorerRole: state.explorerRole } : {}),
        ...(state.userNickname ? { userNickname: state.userNickname } : {}),
      },
    });
    return;
  };

  // ─── Graph wiring ────────────────────────────────────────────────────
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('playbackProfile', playbackProfile)
    .addNode('getProfileConfirmation', getProfileConfirmation, {
      ends: ['presentMap', 'playbackProfile'],
    })
    .addNode('presentMap', presentMap)
    .addNode('askProjectPurpose', askProjectPurpose)
    .addNode('getProjectPurpose', getProjectPurpose, {
      ends: ['askExplorerRole', 'askProjectPurpose'],
    })
    .addNode('askExplorerRole', askExplorerRole)
    .addNode('getExplorerRole', getExplorerRole, {
      ends: ['askEntryEmotion', 'askExplorerRole'],
    })
    .addNode('askEntryEmotion', askEntryEmotion)
    .addNode('getEntryEmotion', getEntryEmotion, {
      ends: ['finishChapter', 'askEntryEmotion'],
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
    .addEdge('chapterIntro', 'playbackProfile')
    .addEdge('playbackProfile', 'getProfileConfirmation')
    .addEdge('presentMap', 'askProjectPurpose')
    .addEdge('askProjectPurpose', 'getProjectPurpose')
    .addEdge('askExplorerRole', 'getExplorerRole')
    .addEdge('askEntryEmotion', 'getEntryEmotion')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
