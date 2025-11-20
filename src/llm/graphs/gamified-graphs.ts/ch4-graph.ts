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

const ChapterPrompt = `
Nombre del capítulo: Capítulo 4: Mirador de mapeo

Objetivo: Guiar al estudiante en la organización de las ideas clave relacionadas con su tema, problemática y enfoque. Se busca establecer relaciones conceptuales que sirvan como base para el planteamiento de una pregunta orientadora o una premisa sólida.

Narrativa de Viaje: El explorador llega a una zona alta y despejada conocida como el Mirador de Mapeo. Desde allí, el cielo está limpio y puede ver los territorios que ha mencionado en su bitácora: temas, ideas recurrentes, intereses personales, comunidades, referentes visuales, autores, e incluso palabras que ha anotado sin saber por qué.
En el centro del mirador hay una gran roca plana donde otros exploradores han trazado mapas con carbón, cuerdas y símbolos. Ahora es su turno: debe dibujar su propia cartografía, conectando esos puntos que hasta ahora parecían aislados. Solo cuando sepa cómo se relacionan entre sí, podrá avanzar con firmeza.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter4GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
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

      Reglas estrictas:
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
      new HumanMessage(`Extrae los conceptos clave de este texto: ${message}`),
    ];
    const schema = z.object({
      topicsAndIdeas: z
        .array(
          z.string().describe(
            `Un concepto clave o término en español o inglés. Debe ser: significativo, 2+ palabras
              si es posible. 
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
    console.debug(topics);
    const goto = topics.length >= 5 ? 'acknowledgeTopics' : 'askForTopics';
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
      Luego motiva al estudiante a construir conexiones entre estos conceptos.
      Invítalo a reflexionar sobre las siguientes preguntas:
        + ¿Qué tienen en común estas ideas?
        +	¿Cuál podría ser la causa o consecuencia de una respecto a otra?
        +	¿Qué concepto las atraviesa a todas?
      Conceptos extraídos a partir de las ideas del usuario:
      {topics}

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

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addNode('askForTopics', askForTopics)
    .addNode('getTopics', getTopics, { ends: [END, 'acknowledgeTopics'] })
    .addNode('acknowledgeTopics', acknowledgeTopics)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', 'askForTopics')
    .addEdge('askForTopics', 'getTopics')
    .addEdge('acknowledgeTopics', END);

  return graphBuilder.compile({ checkpointer });
}
