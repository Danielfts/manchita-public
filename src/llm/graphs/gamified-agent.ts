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

export function gamifiedGraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const generate = async (state: typeof MessagesAnnotation.State) => {
    const humanMessage = state.messages
      .filter((i) => i instanceof HumanMessage)
      .at(0);
    const response = await llm.invoke([humanMessage!]);
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(MessagesAnnotation)
    .addNode('generate', generate)
    .addEdge(START, 'generate')
    .addEdge('generate', END);
  return graphBuilder.compile({ checkpointer });
}
