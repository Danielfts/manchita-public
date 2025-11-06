import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { v4 as uuidv4 } from 'uuid';
import {
  Annotation,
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

export function chapter1GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const askForNickname = async (state: typeof StateAnnotation.State) => {
    const systemMessage = new SystemMessage(SystemMessagePrompt);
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
    // Prompt tailored to extract a single, validated nickname from free-form input.
    const prompt = ChatPromptTemplate.fromTemplate(`
      You extract a preferred nickname from a user's free-form message.

      Instructions:
      - Input is the user's text describing how they'd like to be called.
      - Extract a single concise nickname only (e.g., Pete, Sam, Ana María).
      - Strip helper phrases like: "call me", "you can call me", "my name is", "I'm", "I am", "just".
      - If you cannot confidently identify a nickname, output exactly null

      Validation rules for the nickname:
      - Trim leading/trailing whitespace.
      - 1 to 30 characters.
      - No surrounding quotes or punctuation.
      - No labels like Name:, Nickname:, Title:, etc.

      Output format:
      - Return ONLY the nickname text or null. No extra words.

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

    return ai.nickname;
  };

  const getNickname = async (state: typeof StateAnnotation.State) => {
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
    while (nickname === null) {
      console.debug('Interrupting graph execution!!');
      nicknameMsg = interrupt(lastAiMessage.content);
      nickname = await validateNickname(nicknameMsg ?? '');
      console.debug(`Nickname response :${nickname}`);
    }
    return { messages: [new HumanMessage(nicknameMsg ?? '')] };
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('askForNickname', askForNickname)
    .addNode('getNickname', getNickname)
    .addEdge(START, 'askForNickname')
    .addEdge('askForNickname', 'getNickname')
    .addEdge('getNickname', END);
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
});
