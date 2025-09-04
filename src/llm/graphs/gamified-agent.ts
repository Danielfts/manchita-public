import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { HumanMessage } from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';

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
