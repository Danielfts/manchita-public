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
import { providerStrategy, toolStrategy, createAgent } from 'langchain';
import z from 'zod';
import { RESPONSE_NODE } from '../tags';
import { StateAnnotation, StateType } from './graph-state';
import { SystemMessagePrompt } from './system-prompt';
import { stateGraphFactory } from '../custom-agents';
import { createJournalExtractorNode } from './journal-extractor';
import { createFinalContinueConfirmationNodes } from './final-continue-confirmation';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 4: Mirador de mapeo

Objetivo: Guiar al estudiante en la organización de las ideas clave relacionadas con su tema, problemática y enfoque. Se busca establecer relaciones conceptuales que sirvan como base para el planteamiento de una pregunta orientadora o una premisa sólida.

Narrativa de Viaje: El explorador llega a una zona alta y despejada conocida como el Mirador de Mapeo. Desde allí, el cielo está limpio y puede ver los territorios que ha mencionado en su bitácora: temas, ideas recurrentes, intereses personales, comunidades, referentes visuales, autores, e incluso palabras que ha anotado sin saber por qué.
En el centro del mirador hay una gran roca plana donde otros exploradores han trazado mapas con carbón, cuerdas y símbolos. Ahora es su turno: debe dibujar su propia cartografía, conectando esos puntos que hasta ahora parecían aislados. Solo cuando sepa cómo se relacionan entre sí, podrá avanzar con firmeza.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

const ch4JournalSchema = z.object({
  keyConcepts: z
    .string()
    .describe('Conceptos clave mencionados por el usuario'),
  conceptConnections: z
    .string()
    .describe('Conexiones percibidas entre los conceptos'),
  conceptMap: z.string().describe(
    `Mapa conceptual en formato .mmd usando Mermaid con esta cabecera exacta:
---
config:
  look: handDrawn
  theme: neutral
---

Debe ser un flowchart (no un grafo genérico).
Debe tener exactamente un nodo por cada topic identificado.
Debe tener exactamente un texto de enlace por cada relación identificada entre topics,
representando cada relación como texto del link entre nodos.`,
  ),
});

export function chapter4GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const extractJournalEntry = createJournalExtractorNode(
    llm,
    ch4JournalSchema,
    4,
  );
  const { askReadyToContinue, awaitContinueConfirmation, reassureAndWait } =
    createFinalContinueConfirmationNodes(llm, ChapterSystemMessage);
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Acabas de llegar con el usuario {nickname} al Mirador de Mapeo. Explícale al usuario el lugar en el que están. Solo limitate a describir el mirador, no le expliques el objetivo de la parada al usuario aún.`,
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

  const askForTopics = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `Ahora que le has explicado al usuario el Mirador de Mapeo, pregúntale cuáles son los temas, ideas recurrentes, intereses personales, comunidades, referentes visuales, autores, e incluso palabras que le gustaría explorar para su proyecto de grado. Pídele que escriba al menos 5 temas o ideas.
        Si el usuario ya ha enlistado algunos conceptos, motivalo a que continúe
        hasta que complete al menos 5 temas o ideas. 
        Hasta ahora el usuario ha mencionado los siguientes conceptos válidos:
        {topics}
        `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      { topics: state.topics.join('\n') },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateTopics = async (message: string, currentTopics: string[]) => {
    const messages = [
      new SystemMessage(`
      # Identidad
      Eres un analizador semántico especializado en proyectos de grado de diseño.

      # Instrucciones
      Tu tarea es extraer únicamente conceptos válidos del mensaje del usuario y devolverlos como una lista JSON de strings, sin texto adicional.

      Los conceptos válidos incluyen:
      temas
      ideas recurrentes
      intereses personales
      comunidades o grupos
      referentes visuales
      autores
      estilos artísticos o de diseño
      palabras individuales significativas
      cualquier elemento que aporte valor conceptual al proyecto

      # Reglas estrictas:
      No generes conceptos que no aparezcan o no estén implícitos en el mensaje.
      No inventes palabras ni incluyas texto sin sentido, balbuceos o cadenas aleatorias.
      Ignora respuestas vacías o evasivas como “no sé”, “nada”, “x”, “asdf”, etc.
      Si el mensaje no contiene conceptos válidos, devuelve una lista vacía: [].
      El resultado debe ser estrictamente un array JSON.

      # Ejemplos
      <user_message id="example-1">
      Estoy explorando la relación entre la arquitectura brutalista y la percepción emocional en espacios públicos.
      </user_message>

      <assistant_response id="example-1">
      ["arquitectura brutalista", "percepción emocional", "espacios públicos"]
      </assistant_response>

      <user_message id="example-2">
      Me interesa trabajar con referencias de Bauhaus y diseño tipográfico modular.
      </user_message>

      <assistant_response id="example-2">
      ["Bauhaus", "diseño tipográfico modular"]
      </assistant_response>

      <user_message id="example-3">
      asdfgh nada de ideas hoy la verdad.
      </user_message>

      <assistant_response id="example-3">
      []
      </assistant_response>

      <user_message id="example-4">
      Quiero investigar cómo la cultura del skate influye en el diseño de identidad visual urbana.
      </user_message>

      <assistant_response id="example-4">
      ["cultura del skate", "diseño de identidad visual urbana"]
      </assistant_response>

      <user_message id="example-5">
      Estoy pensando en trabajar con collage digital y referentes de arte pop.
      </user_message>

      <assistant_response id="example-5">
      ["collage digital", "arte pop"]
      </assistant_response>

      <user_message id="example-6">
      No sé, cualquier cosa está bien.
      </user_message>

      <assistant_response id="example-6">
      []
      </assistant_response>

      <user_message id="example-7">
      Me interesa la fotografía documental y el trabajo de Vivian Maier.
      </user_message>

      <assistant_response id="example-7">
      ["fotografía documental", "Vivian Maier"]
      </assistant_response>

      <user_message id="example-8">
      adsñfj, asdfoiqwmcx, apoiqwedof
      </user_message>

      <assistant_response id="example-8">
      []
      </assistant_response>

      <user_message id="example-9">
      eeeee, adaaaaaa , nonooonononooafsdjfl**?:
      </user_message>

      <assistant_response id="example-9">
      []
      </assistant_response>
      `),
      new HumanMessage(
        `Extrae los conceptos presentes de este texto: ${message}`,
      ),
    ];
    const schema = z.object({
      topicsAndIdeas: z
        .array(
          z.string().describe(
            `Un concepto clave o término en español o inglés. Debe ser: significativo, 
              NO palabras de relleno
              NO pronombres
              NO palabras genéricas
              NO cadenas de texto basura`,
          ),
        )
        .describe(
          'Lista de temas e ideas de interés para el proyecto de grado del usuario',
        ),
    });
    const agent = createAgent({
      model: llm,
      responseFormat: providerStrategy(schema),
    });
    const result = await agent.invoke({ messages });
    return result.structuredResponse.topicsAndIdeas;
  };

  const getTopics = async (state: StateType) => {
    const humanResponse = interrupt('Get the user topics');
    const topics = await validateTopics(humanResponse, state.topics);
    const allTopics = [...state.topics, ...topics];
    console.debug('Topics identified', allTopics);
    const goto = allTopics.length >= 5 ? 'acknowledgeTopics' : 'askForTopics';
    return new Command({
      goto,
      update: {
        topics,
        messages: [new HumanMessage(humanResponse)],
      },
    });
  };

  const acknowledgeTopics = async (state: StateType) => {
    const promptTemplate = ChatPromptTemplate.fromTemplate(`
      Reconoce los conceptos que ha identificado el usuario y haz un comentario 
      sobre estos y cómo puede relacionarlos con el proyecto de grado. 
      No le preguntes al usuario si quiere agregar más temas ni le sugieras que puede agregar más temas.
      `);
    const prompt = await promptTemplate.invoke({
      topics: state.topics.join('\n'),
    });
    const response = await llm.invoke(
      [
        ChapterSystemMessage,
        ...state.messages,
        new SystemMessage(prompt.toString()),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const askForTopicConnections = async (state: StateType) => {
    const validConnectionsCount = state.topicConnections.length;
    const remainingConnections = Math.max(0, 3 - validConnectionsCount);
    const stopInstruction =
      validConnectionsCount >= 3
        ? `El usuario ya tiene al menos tres conexiones válidas. Ahora sí, pregúntale si desea continuar anotando relaciones o si desea parar.`
        : `Al usuario le faltan {remainingConnections} conexiones válidas para completar tres.
      NO le preguntes si desea parar ni si quiere detenerse todavía.
      Debes pedirle explícitamente que complete las conexiones faltantes.`;

    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      ...state.messages,
      [
        'system',
        `
      Motiva al estudiante a construir al menos tres conexiones entre los 
      conceptos que ha recolectado o a completar la cantidad de conexiones que 
      le hace falta para completar al menos tres.
      Invítalo a reflexionar sobre las siguientes preguntas:
        + ¿Qué tienen en común estas ideas?
        +	¿Cuál podría ser la causa o consecuencia de una respecto a otra?
        +	¿Qué concepto las atraviesa a todas?

      Conexiones válidas actuales: {validConnectionsCount}
      Conexiones faltantes para completar 3: {remainingConnections}

      {stopInstruction}
      
      # Contexto

      ## Conceptos extraídos a partir de las ideas del usuario:

      {topics}
      
      ## Conexiones válidas entre las ideas que ha construido el usuario:

      {connections}
      `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        validConnectionsCount,
        remainingConnections,
        stopInstruction,
        topics: state.topics.map((e) => `+ ${e}`).join('\n'),
        connections: state.topicConnections.map((e) => `+ ${e}`).join('\n'),
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const validateTopicConnections = async (
    connectionsText: string,
    topics: string[],
    currentConnections: string[],
  ) => {
    const systemMessageText = `
      # Identidad
      Eres un analizador semántico especializado en detectar relaciones entre conceptos dentro de mensajes en lenguaje natural. Tu función es identificar frases del usuario que conecten explícitamente dos o más conceptos proporcionados previamente y devolver únicamente esas relaciones como una lista JSON de strings.

      # Instrucciones
      - Recibirás dos insumos:
        1. Una lista de conceptos (strings).
        2. Un texto del usuario en lenguaje natural.

      - Tu tarea es:
        1. Detectar si el texto contiene frases, oraciones o fragmentos que establezcan una relación explícita o implícita entre dos o más de los conceptos.
        2. Extraer solamente las frases relevantes donde aparezca claramente la relación.
        3. Devolverlas en una lista JSON de strings.
        4. Si no existen relaciones, devolver una lista vacía ([]).

      - Las relaciones deben:
        - Contener al menos dos conceptos mencionados claramente (o levemente parafraseados).
        - Mantener la idea central del fragmento original del usuario.
        - Ser frases completas, claras y autónomas.
        - Puedes corregir ortografía leve si ayuda a la claridad, sin alterar el significado.

      # Reglas estrictas
      1. Nunca inventes relaciones. Si el usuario no conecta conceptos, devuelve [].
      2. No devuelvas análisis ni explicaciones: solo la lista JSON.
      3. Las frases extraídas deben existir en el mensaje original, con posibilidad de una ligera reescritura para mejorar claridad.
      4. No infieras relaciones metafóricas no mencionadas.
      5. La salida debe ser siempre una lista JSON válida.
      6. No devuelvas los conceptos aislados, solo frases que describan relaciones.
      7. Si el usuario escribe un concepto con errores ortográficos evidentes, debes normalizarlo (ej. “linking park” → “Linkin Park”).

      # Ejemplos
      \`\`\`xml
      <concepts_detected id="example-1">
      ["arquitectura brutalista", "percepción emocional en espacios públicos"]
      </concepts_detected>

      <user_message id="example-1">
      Estoy explorando la relación entre la arquitectura brutalista y la percepción emocional en espacios públicos.
      </user_message>

      <assistant_response id="example-1">
      ["la arquitectura brutalista se relaciona con la percepción emocional en espacios públicos"]
      </assistant_response>


      <concepts_detected id="example-2">
      ["cine expresionista alemán", "iluminación teatral"]
      </concepts_detected>

      <user_message id="example-2">
      Creo que el cine expresionista alemán influye mucho en cómo percibimos la iluminación teatral, especialmente por su enfoque en sombras y contrastes.
      </user_message>

      <assistant_response id="example-2">
      ["el cine expresionista alemán influye en la iluminación teatral por su énfasis en sombras y contrastes"]
      </assistant_response>


      <concepts_detected id="example-3">
      ["música techno", "arquitectura posmoderna"]
      </concepts_detected>

      <user_message id="example-3">
      Tengo interés en estudiar cómo se conectan la música techno y la arquitectura posmoderna, aunque todavía no sé muy bien cómo ocurre esa relación.
      </user_message>

      <assistant_response id="example-3">
      ["la música techno y la arquitectura posmoderna se conectan aunque el usuario expresa no saber cómo ocurre esa relación"]
      </assistant_response>

      
      <concepts_detected id="example-4">
      []
      </concepts_detected>

      <user_message id="example-4">
      Los gatos son lindos y las computadoras son rápidas.
      </user_message>

      <assistant_response id="example-4">
      []
      </assistant_response>


      <concepts_detected id="example-5">
      []
      </concepts_detected>

      <user_message id="example-5">
      sdafñasdf, weoiruwer xxzcmiqw nooononono adsfasdf!!
      </user_message>

      <assistant_response id="example-5">
      []
      </assistant_response>


      <concepts_detected id="example-6">
      ["arquitectura brutalista", "percepción emocional"]
      </concepts_detected>

      <user_message id="example-6">
      asdfasdf arquitectura brutalista asdfasd pero no relación asdfasd percepción emocional asdf.
      </user_message>

      <assistant_response id="example-6">
      []
      </assistant_response>
      \`\`\`
`;

    const systemMessage = new SystemMessage(systemMessageText);

    const inputTemplate = ChatPromptTemplate.fromMessages([
      systemMessage,
      [
        'human',
        `Dados los temas identificados, extrae las relaciones entre los conceptos a partir del texto del usuario:
      Conceptos identificados:
      {topics}

      Texto del usuario:
      {message}
        `,
      ],
    ]);
    const schema = z.object({
      relaciones: z
        .array(
          z
            .string()
            .describe(
              'Una frase completa que expresa una relación explícita o implícita entre al menos dos de los conceptos proporcionados.',
            ),
        )
        .describe(
          'Lista de frases identificadas en el texto del usuario que establecen relaciones claras entre los conceptos. Puede estar vacía si no se encontraron relaciones.',
        ),
    });

    const agent = createAgent({
      model: llm,
      responseFormat: providerStrategy(schema),
    });
    const messages = await inputTemplate.formatMessages({
      topics,
      message: connectionsText,
    });
    const result = await agent.invoke({ messages });
    return result.structuredResponse.relaciones;
  };

  const validateWantsToStop = async (message: string) => {
    const systemPrompt = `
      # Identidad
      
      Eres un asistente de clasificación que determina si el usuario quiere 
      continuar con la conversación. El contexto es que el usuario esta
      suministrando ejemplos de conexiones entre conceptos e ideas.
      # Instrucciones
      
      + Si el mensaje denota una respuesta negativa, o un deseo explícito de 
      parar, debes retornar el objeto JSON 
        {
          stop: true
        }
      .

      + Si la intención del usuario no es clara, o si es claro que el usuario
      no desea detener la conversación, retorna 
        {
          stop: false
        }
      .

      # Ejemplos

      <user_message id="example-1">
      Yo creo que está bien así
      </user_message>

      <assistant_response id="example-1">
      {
        stop: true
      }
      </assistant_response>

      <user_message id="example-2">
      neh, ya no quiero seguir dando relaciones
      </user_message>

      <assistant_response id="example-2">
      {
        stop: true
      }
      </assistant_response>

      <user_message id="example-3">
      No
      </user_message>

      <assistant_response id="example-3">
      {
        stop: true
      }
      </assistant_response>

      <user_message id="example-4">
      Yo pienso que el concepto A se relaciona con B por el motivo C
      </user_message>

      <assistant_response id="example-4">
      {
        stop: false
      }
      </assistant_response>
    `;
    const prompt = ChatPromptTemplate.fromMessages([
      new SystemMessage(systemPrompt),
      [
        `human`,
        `Clasifica el siguiente mensaje del usuario: 
        Mensaje del usuario: {message}`,
      ],
    ]);
    const schema = z.object({
      stop: z.boolean()
        .describe(`Whether the user wants to stop the conversation
        or gave a negative answer.`),
    });
    const messages = await prompt.formatMessages({ message });
    const agent = createAgent({
      model: llm,
      responseFormat: providerStrategy(schema),
    });
    const result = await agent.invoke({ messages });
    return result.structuredResponse.stop;
  };

  const getTopicConnections = async (state: StateType) => {
    const humanResponse = interrupt('get topic connections');
    if (state.topicConnections.length >= 3) {
      const stop = await validateWantsToStop(humanResponse);
      console.debug('User wants to stop: ', stop);
      if (stop) {
        return new Command({
          goto: 'finishChapter',
          update: {
            messages: [new HumanMessage(humanResponse)],
          },
        });
      }
    }
    const connections = await validateTopicConnections(
      humanResponse,
      state.topics,
      state.topicConnections,
    );
    console.debug('Identified topic connections: ', [
      ...state.topicConnections,
      ...connections,
    ]);
    const goto = 'askForTopicConnections';
    return new Command({
      goto,
      update: {
        messages: [new HumanMessage(humanResponse)],
        topicConnections: connections,
      },
    });
  };

  const finishChapter = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ...state.messages,
      [
        'system',
        `El usuario ha sido exitoso al identificar conceptos que le 
        interesan para su proyecto de grado y las relaciones entre estos. 
        Comienza por enlistar en bullet points los conceptos que este mencionó,
        luego enlista las relaciones que planteó entre estas. 
        Finalmente, felicítalo por su trabajo e invitalo a continuar caminando
        en la aventura. No le preguntes si quiere seguir explorando temas o 
        conexiones (el capítulo ya terminó). Solo motivalo a seguir caminando.
        
        # Contexto

        ## Temas identificados del usuario

        {topics}
        
        ## Relaciones identificadas del usuario

        {connections}

        `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        topics: state.topics.map((e) => `+ ${e}`).join('\n'),
        connections: state.topicConnections.map((e) => `+ ${e}`).join('\n'),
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
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForTopics', askForTopics)
    .addNode('getTopics', getTopics, {
      ends: ['askForTopics', 'acknowledgeTopics'],
    })
    .addNode('acknowledgeTopics', acknowledgeTopics)
    .addNode('askForTopicConnections', askForTopicConnections)
    .addNode('getTopicConnections', getTopicConnections, {
      ends: ['finishChapter', 'askForTopicConnections'],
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
    .addEdge('chapterIntro', 'askForTopics')
    .addEdge('askForTopics', 'getTopics')
    .addEdge('acknowledgeTopics', 'askForTopicConnections')
    .addEdge('askForTopicConnections', 'getTopicConnections')
    .addEdge('finishChapter', 'extractJournalEntry')
    .addEdge('extractJournalEntry', 'askReadyToContinue')
    .addEdge('askReadyToContinue', 'awaitContinueConfirmation')
    .addEdge('reassureAndWait', 'awaitContinueConfirmation')
    .addEdge('end_node', END);

  return graphBuilder.compile({ checkpointer });
}
