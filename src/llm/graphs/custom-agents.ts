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
      schema: z.object({
        query: z.string(),
      }),
      responseFormat: 'content_and_artifact',
    },
  );

  const generateTitle = async ({
    humanMessage,
    binaryScore,
  }: {
    humanMessage: string;
    binaryScore: 'yes' | 'no';
  }) => {
    if (binaryScore === 'no') return ['', null];
    const prompt = ChatPromptTemplate.fromTemplate(
      `You are a system that generates short, descriptive titles for conversations
      Given the following message from a user:
      "{message}"
      Generate a short and descriptive title that summarizes the main topic 
      of the conversation. The title should be:
      - Brief (3 to 5 words)
      - Clear and specific
      - Title-case (capitalize major words)
      - No punctuation
      - No quotes or labels like "Topic:" or "Title:" 
      `,
    );
    const model = llm;
    const chain = prompt.pipe(model);
    const aiResponse = await chain.invoke({
      message: humanMessage,
    });
    return ['', aiResponse.content];
  };

  const generateTitleTool = tool(generateTitle, {
    name: 'generate_title_tool',
    description: 'Generates a title based a message from the user',
    responseFormat: 'content_and_artifact',
    schema: z.object({
      humanMessage: z.string().describe('The human message to be summarized'),
      binaryScore: z
        .enum(['yes', 'no'])
        .describe("Relevance score 'yes' or 'no'"),
    }),
  });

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
    const model = llm.bindTools([generateTitleTool], {
      tool_choice: generateTitleTool.name,
    });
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

    const toolCall = aiResponse.tool_calls![0];
    const score = toolCall.args.binaryScore;
    if (score === 'yes') {
      console.debug('Is relevant');
    } else if (score === 'no') {
      console.debug('Is Not relevant');
    }
    const toolResponse: ToolMessage = await generateTitleTool.invoke(toolCall);
    const resultMessage =
      score === 'yes'
        ? [
            new AIMessage({
              content: toolResponse.artifact,
              name: 'title',
            }),
          ]
        : [];
    return { messages: resultMessage };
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
    .addNode('queryOrRespond', queryOrRespond)
    .addNode('tools', tools)
    .addNode('generate', generate)
    .addEdge(START, 'checkSubstantiveness')
    .addEdge('checkSubstantiveness', 'queryOrRespond')
    .addConditionalEdges('queryOrRespond', toolsCondition, {
      __end__: '__end__',
      tools: 'tools',
    })
    .addEdge('tools', 'generate')
    .addEdge('generate', END);

  return graphBuilder.compile({ checkpointer });
}
