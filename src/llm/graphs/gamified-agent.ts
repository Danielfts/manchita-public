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
import { AIMessageChunk, HumanMessage } from '@langchain/core/messages';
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
    const prompt = ChatPromptTemplate.fromTemplate(
      `Analiza la entrada y traducela al italiano. Aquí está la entrada:
          \n ------- \n
          {message} 
          \n ------- \n
          Sólo entrega el mensaje traducido:`,
    );
    const response = await prompt
      .pipe(llm)
      .invoke({ message: humanMessage?.content });
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(MessagesAnnotation)
    .addNode('generate', generate)
    .addEdge(START, 'generate')
    .addEdge('generate', END);
  return graphBuilder.compile({ checkpointer });
}

export function scriptReader(script: string[]) {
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
