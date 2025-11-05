import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { v4 as uuidv4 } from 'uuid';
import {
  Annotation,
  END,
  interrupt,
  MessagesAnnotation,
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
import { ChatPromptTemplate, PromptTemplate } from '@langchain/core/prompts';
import { interval, map, Observable, take } from 'rxjs';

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
  const generate = async (state: typeof StateAnnotation.State) => {
    const humanMessage = state.messages
      .filter((i) => i instanceof HumanMessage)
      .at(-1);
    const systemMessage = new SystemMessage(SystemMessagePrompt);
    const conversationMessages = state.messages.filter(
      (msg) =>
        msg instanceof HumanMessage ||
        (msg instanceof AIMessage && (msg.tool_calls ?? []).length === 0) ||
        (msg instanceof AIMessageChunk &&
          (msg.tool_call_chunks ?? []).length === 0),
    );

    const response = await llm.invoke([systemMessage, ...conversationMessages]);
    return { messages: [response] };
  };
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
    const chain = prompt.pipe(llm);
    const aiResponse = await chain.invoke({
      username,
    });

    return { messages: [aiResponse] };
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
    console.debug('Interrupting graph execution!!');
    const nickname = interrupt(lastAiMessage.content);
    console.debug(`Nickname response :${nickname}`);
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
  return interval(30).pipe(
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
