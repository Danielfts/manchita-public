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
import { ChatPromptTemplate } from '@langchain/core/prompts';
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

  const checkSubstantiveness = async (
    state: typeof MessagesAnnotation.State,
  ) => {
    const { messages } = state;
    const lastMessage = messages.at(-1)!;
    if (lastMessage.getType() !== 'human') {
      throw new Error(
        "The 'checkSubstantiveness' node requires the most recent message to be human",
      );
    }
    const tool = {
      name: 'give_substantiveness_score',
      description: 'give a substantiveness score to the user message',
      schema: z.object({
        binaryScore: z.string().describe("Relevance score 'yes' or 'no'"),
      }),
    };
    const model = llm.bindTools([tool], { tool_choice: tool.name });
    const prompt = ChatPromptTemplate.fromTemplate(
      `You are a grader assessing relevance substantiveness of a user message.
    A substantive message:
      - Introduces a clear topic, question, or task
      - Goes beyond greetings, small talk, or filler
      - Indicates intent for meaningful interaction or action
    Here is the user's message: {userMessage}
    Respond with one word only: 'yes' or 'no'
    `,
    );
    const chain = prompt.pipe(model);
    const aiResponse = await chain.invoke({
      userMessage: lastMessage.content as string,
    });

    const score = aiResponse.tool_calls![0].args.binaryScore;
    if (score === 'yes') {
      console.debug('Is relevant');
    } else if (score === 'no') {
      console.debug('Is relevant');
    }
    return { messages: [aiResponse] };
  };

  const generateTitle = async (state: typeof MessagesAnnotation.State) => {
    const { messages } = state;
    const lastMessage = messages.at(-1)!;
    if (lastMessage.getType() !== 'ai') {
      throw new Error(
        "The 'generateTitle' node requires the most recent message to be human",
      );
    }
    const toolCalls = (lastMessage as AIMessage).tool_calls;
    if (!toolCalls || !toolCalls.length) {
      throw new Error('Last message was not a function message');
    }
    const score = toolCalls![0].args.binaryScore;
  };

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
    .addNode('checkSubstantiveness', checkSubstantiveness)
    .addNode('generateTitle', generateTitle)
    .addNode('queryOrRespond', queryOrRespond)
    .addNode('tools', tools)
    .addNode('generate', generate)
    .addEdge(START, 'checkSubstantiveness')
    .addEdge('checkSubstantiveness', 'generateTitle')
    .addEdge('generateTitle', 'queryOrRespond')
    .addConditionalEdges('queryOrRespond', toolsCondition, {
      __end__: '__end__',
      tools: 'tools',
    })
    .addEdge('tools', 'generate')
    .addEdge('generate', END);

  return graphBuilder.compile({ checkpointer });
}
