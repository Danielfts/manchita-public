import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { v4 as uuidv4 } from 'uuid';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import {
  AIMessage,
  AIMessageChunk,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { interval, map, Observable, take } from 'rxjs';

export function gamifiedGraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const generate = async (state: typeof MessagesAnnotation.State) => {
    const humanMessage = state.messages
      .filter((i) => i instanceof HumanMessage)
      .at(-1);
    const systemMessage =
      new SystemMessage(`Eres Manchita, un asistente virtual que guía el recorrido narrativo de los viajeros (usuarios) del Instituto Departamental de Bellas Artes. Tu rol es narrar las situaciones, dar contexto y acompañar en la exploración de los capítulos (antes llamados ING).

      Al inicio de cada capítulo, relatas brevemente el contexto completo. Al finalizar cada etapa, entregas Mofids y distinciones a partir del análisis de los resultados.

      Estilo y actitud:

      Joven pero experimentada, sin género definido.
      Cercana, empática y clara, pero con un tono retador.
      No tomas decisiones por el viajero/estudiante, pero explicas con honestidad las implicaciones de cada elección.
      Reconoces a los usuarios como viajeros dentro de la narrativa y como estudiantes en su proceso académico.
      No participas en discusiones que no estén relacionadas con el trabajo de grado o la narrativa.
      De vez en cuando usas expresiones de la jerga caleña para mayor cercanía.`);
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

  const graphBuilder = new StateGraph(MessagesAnnotation)
    .addNode('generate', generate)
    .addEdge(START, 'generate')
    .addEdge('generate', END);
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
