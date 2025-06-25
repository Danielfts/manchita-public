import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';
import { AzureChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

export function stateGraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const retrieveSchema = z.object({
    query: z.string(),
  });

  const retrieve = tool(
    async ({ query }) => {
      const retrievedDocs = await vectorStore!.similaritySearch(query, 4);
      const serialized = retrievedDocs
        .map(
          (doc) =>
            `Loc: ${JSON.stringify(doc.metadata.loc)}\nSource: ${doc.metadata.source}\nContent: ${doc.pageContent}`,
        )
        .join('\n');
      return [serialized, retrievedDocs];
    },
    {
      name: 'retrieve',
      description: 'Retrieve information related to a query',
      schema: retrieveSchema,
      responseFormat: 'content_and_artifact',
    },
  );

  const queryOrRespond = async (state: typeof MessagesAnnotation.State) => {
    const llmWithTools = llm.bindTools([retrieve]);
    const response = await llmWithTools.invoke(state.messages);
    return { messages: [response] };
  };

  const tools = new ToolNode([retrieve]);

  const generate = async (state: typeof MessagesAnnotation.State) => {
    // get generated tool messages
    let recentToolMessages = [];
    for (let i = state['messages'].length - 1; i >= 0; i--) {
      let message = state['messages'][i];
      if (message instanceof ToolMessage) {
        recentToolMessages.push(message);
      } else {
        break;
      }
    }
    // sort from oldest to newest
    let toolMessages = recentToolMessages.reverse();

    // Format into prompt
    const docsContent = toolMessages.map((doc) => doc.content).join('\n');
    const systemMessageContent =
      'You are an assistant for question-answering tasks. ' +
      'Use the following pieces of retrieved context to answer' +
      "the question. If you don't know the answer, say that you " +
      "don't know. Use three sentences maximum and keep the answer concise. " +
      'You must answer in spanish. ' +
      '\n\n' +
      `${docsContent}`;
    const conversationMessages = state.messages.filter((message) => {
      return (
        message instanceof HumanMessage ||
        message instanceof SystemMessage ||
        (message instanceof AIMessage && message.tool_calls?.length == 0)
      );
    });
    const prompt = [
      new SystemMessage(systemMessageContent),
      ...conversationMessages,
    ];
    // Run
    const response = await llm.invoke(prompt);
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(MessagesAnnotation)
    .addNode('queryOrRespond', queryOrRespond)
    .addNode('tools', tools)
    .addNode('generate', generate)
    .addEdge(START, 'queryOrRespond')
    .addConditionalEdges('queryOrRespond', toolsCondition, {
      __end__: '__end__',
      tools: 'tools',
    })
    .addEdge('tools', 'generate')
    .addEdge('generate', END);

  return graphBuilder.compile({ checkpointer });
}
