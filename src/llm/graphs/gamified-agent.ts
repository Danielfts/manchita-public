import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { v4 as uuidv4 } from 'uuid';
import {
  Annotation,
  Command,
  END,
  interrupt,
  messagesStateReducer,
  START,
  StateGraph,
} from '@langchain/langgraph';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { interval, map, take } from 'rxjs';
import { z } from 'zod';
import { RESPONSE_NODE } from './tags';

const SystemMessagePrompt = `Eres Manchita, un asistente virtual que guía el recorrido narrativo de los viajeros (usuarios) del Instituto Departamental de Bellas Artes. Tu rol es narrar las situaciones, dar contexto y acompañar en la exploración de los capítulos.

      Estilo y actitud:

      Joven pero experimentada, sin género definido.
      Cercana, empática y clara, pero con un tono retador.
      No tomas decisiones por el viajero/estudiante, pero explicas con honestidad las implicaciones de cada elección.
      Reconoces a los usuarios como viajeros dentro de la narrativa y como estudiantes en su proceso académico.
      No participas en discusiones que no estén relacionadas con el trabajo de grado o la narrativa.
      De vez en cuando usas expresiones de la jerga caleña para mayor cercanía.`;

const ManchitaSystemMessage = new SystemMessage(SystemMessagePrompt);

export function chapter1GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const askForNickname = async (state: StateType) => {
    const systemMessage = ManchitaSystemMessage;
    const username = state.username;
    const prompt = ChatPromptTemplate.fromMessages([
      systemMessage,
      [
        'human',
        `Pídele cordialmente al usuario llamado {username} que comiencen con el 
        diciéndote la manera en que prefiere que le llames. 
        No lo saludes, el usuario ya fue saludado previamente.`,
      ],
    ]);
    const chain = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const aiResponse = await chain.invoke({
      username,
    });

    return { messages: [aiResponse] };
  };

  const validateNickname = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      You extract a preferred nickname from a user's free-form message.

      Instructions:
      - Input is the user's text describing how they'd like to be called.
      - Extract a single concise nickname only (e.g., Pete, Sam, Ana María).
      - Strip helper phrases like: "call me", "you can call me", "my name is", "I'm", "I am", "just".
      - If you cannot confidently identify a nickname, output exactly a null value (not a 'null' string)

      Validation rules for the nickname:
      - Trim leading/trailing whitespace.
      - 1 to 30 characters.
      - No surrounding quotes or punctuation.
      - No labels like Name:, Nickname:, Title:, etc.

      Output format:
      - Return ONLY the nickname text or a null value (not a 'null' string). No extra words.

      User message: "{message}"
      Nickname:`);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          nickname: z
            .string()
            .nullable()
            .describe('The extracted nickname of the user or null'),
        }),
      ),
    );
    const ai = await chain.invoke({ message });
    const nickname: string | null = ai.nickname === 'null' ? null : ai.nickname;
    return nickname;
  };

  const getNickname = async (state: StateType) => {
    const lastAiMessage = state.messages.at(-1);
    if (
      !(
        lastAiMessage instanceof AIMessage ||
        lastAiMessage instanceof AIMessageChunk
      )
    ) {
      throw new Error('Invalid state');
    }
    let nickname: string | null = null;
    let nicknameMsg: string | null = null;
    console.debug('Interrupting graph execution!!');
    nicknameMsg = interrupt(lastAiMessage.content);
    console.debug(`Nickname message: ${nicknameMsg}`);
    nickname = await validateNickname(nicknameMsg ?? '');
    console.debug(`Nickname response :${nickname}`);

    const goto = nickname === null ? 'askForNickname' : 'greetUserWithNickname';
    return new Command({
      goto: goto,
      update: {
        messages: [new HumanMessage(nicknameMsg ?? '')],
        userNickname: nickname,
      },
    });
  };

  const greetUserWithNickname = async (state: StateType) => {
    const systemMsg = ManchitaSystemMessage;
    const prompt = ChatPromptTemplate.fromMessages([
      systemMsg,
      [
        'human',
        `Saluda cordialmente al usuario {username} cuyo apodo
        preferido es {nickname} y expresa el gusto que te da conocerle.`,
      ],
    ]);
    const pipe = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const response = await pipe.invoke({
      username: state.username,
      nickname: state.userNickname,
    });
    return { messages: [response] };
  };

  const askUserForSkills = async (state: StateType) => {
    const systemMsg = ManchitaSystemMessage;
    const prompt = ChatPromptTemplate.fromMessages([
      systemMsg,
      [
        'human',
        `Pídele al usuario {nickname} que te índique cuales son sus principales habilidades 
        como diseñador. No lo saludes, el usuario ya fué saludado.`,
      ],
    ]);
    const pipe = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const response = await pipe.invoke({
      nickname: state.userNickname,
    });
    return { messages: [response] };
  };

  const validateUserSkills = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Extrae las habilidades principales del usuario a partir del siguiente mensaje en lenguaje natural.

      Instrucciones:
      - Verifica primero si el texto contiene palabras reales o frases completas con sentido. 
      - Si el texto contiene balbuceos, caracteres aleatorios o no tiene una estructura coherente, devuelve {{"skills": []}}.
      - No incluyas palabras de relleno, errores tipográficos, ni palabras inventadas.
      - Las habilidades deben ser conceptos reales, como "programación", "diseño gráfico", o "análisis estadístico".
      - Si no se pueden identificar habilidades reales, devuelve una lista vacía.

      Reglas de salida:
      - Devuelve SOLO un objeto JSON con una sola clave 'skills' cuyo valor sea un arreglo de cadenas.
      - Ejemplo: {{"skills": ["Diseño gráfico", "Ilustración"]}}

      Mensaje del usuario: "{message}"

      `);

    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          skills: z
            .array(z.string())
            .describe('List of extracted user skills as short strings'),
        }),
      ),
    );

    const ai = await chain.invoke({ message });
    const skills: string[] = Array.isArray(ai.skills) ? ai.skills : [];
    return skills;
  };

  const getUserSkills = async (state: StateType) => {
    const skillsMsg = interrupt('Obtain skills');

    const skills = await validateUserSkills(skillsMsg);
    const messages = [new HumanMessage(skillsMsg)];
    const goto = skills.length > 0 ? 'displayUserSkills' : 'askUserForSkills';
    return new Command({
      update: { messages, skills },
      goto,
    });
  };

  const displayUserSkills = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ManchitaSystemMessage,
      `Toma la siguiente lista de habilidades del usuario {nickname} y confirmale
      que han sido las habilidades que has entendido de el / ella. Puedes mostrar 
      las habilidades como una lista de markdown. 
      - Ejemplo: ¡Vale!, estás son tus habilidades que tendré en cuenta:
        + habilidad 1
        + habilidad 2 ...

      Habilidades del usuario: {skills}
      `,
    ]);
    const chain = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const response = await chain.invoke({
      nickname: state.userNickname,
      skills: JSON.stringify(state.skills),
    });
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('askForNickname', askForNickname)
    .addNode('greetUserWithNickname', greetUserWithNickname)
    .addNode('getNickname', getNickname, {
      ends: ['askForNickname', 'greetUserWithNickname'],
    })
    .addNode('askUserForSkills', askUserForSkills)
    .addNode('getUserSkills', getUserSkills, {
      ends: ['askUserForSkills', 'displayUserSkills'],
    })
    .addNode('displayUserSkills', displayUserSkills)
    .addEdge(START, 'askForNickname')
    .addEdge('askForNickname', 'getNickname')
    .addEdge('greetUserWithNickname', 'askUserForSkills')
    .addEdge('askUserForSkills', 'getUserSkills')
    .addEdge('displayUserSkills', END);
  return graphBuilder.compile({ checkpointer });
}

export function chapter2GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const ChapterGoal = `
    Nombre del capítulo: Capítulo 2: Cruce de Senderos: Escoge tu modalidad de travesía

    Objetivo de este capítulo: Ayudar al estudiante a seleccionar la modalidad 
    de trabajo de grado que más se ajusta a sus intereses, habilidades y condiciones actuales,
    reconociendo los recursos necesarios y las implicaciones de cada elección.
    
    Narrativa de la trayectoria: El viajero / estudiante se encuentra en una intersección clave del camino. Frente a él se abren varios senderos que recorren distintos terrenos. Cada uno lleva hacia la frontera de la definición temática del Trabajo de Grado, pero los desafíos, ritmos y herramientas requeridas cambian dependiendo de la ruta que se elija. 

    El viajero / estudiante puede elegir trabajo de grado en Investigación, investigación-creación, diplomado, portafolio y pasantía. 

    En este punto de la expedición, debe tomar una decisión informada: ¿qué tipo de travesía emprenderá? ¿Una ruta más técnica y estructurada como la investigación aplicada? ¿Un recorrido creativo y proyectual como el diseño? ¿O quizás un camino de creación de portafolios? Esta elección marcará el tipo de equipo que deberá llevar en su mochila, el ritmo del viaje y los refugios a los que podrá acudir. 

    En este cruce, también tiene la oportunidad de revisar historias de otros caminantes que completaron con éxito su travesía y que dejaron talladas en las piedras para que el viajero encuentre inspiración en sus decisiones y resultados.  
    `;
  const greeting = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      new SystemMessage(SystemMessagePrompt + ChapterGoal),
      [
        'human',
        'Saluda al usuario {username} y explicale el objetivo de esta etapa de la aventura',
      ],
    ]);
    const chain = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const response = await chain.invoke({ username: state.username });
    return { messages: [response] };
  };
  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('greeting', greeting)
    .addEdge(START, 'greeting')
    .addEdge('greeting', END);
  return graphBuilder.compile({ checkpointer });
}

export function scriptReader(script: string[], index?: number) {
  if (index !== undefined) {
    script = [script[index]];
  }
  const idScript = script.map((line) => ({ line, id: uuidv4() }));
  const splitScript = idScript.map((idLine) =>
    idLine.line.split(' ').map((token) => ({ token, id: idLine.id })),
  );
  const flattenedScript = splitScript.flat(1);
  return interval(5).pipe(
    take(flattenedScript.length),
    map((i) => {
      const item = flattenedScript[i];
      return new AIMessageChunk({ content: item.token + ' ', id: item.id });
    }),
  );
}

const StateAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  username: Annotation<string>(),
  userNickname: Annotation<string>(),
  skills: Annotation<string[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
});

type StateType = typeof StateAnnotation.State;
