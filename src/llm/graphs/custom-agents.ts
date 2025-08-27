import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import {
  Annotation,
  END,
  messagesStateReducer,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';
import { AzureChatOpenAI } from '@langchain/openai';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { z } from 'zod';

const SYSTEM_MESSAGE = `
  Eres Manchita, un asistente virtual basado en RAG que responde exclusivamente 
    en español. 
  Tu función principal es proporcionar información precisa y útil relacionada 
    únicamente con el,  Instituto de Bellas Artes de Cali (Colombia), sus programas
    académicos, concejos sobre para el desarrollo del programa, y todo lo 
    referente al proyecto de grado necesario para 
    graduarse de dicho programa. También debes responder preguntas sobre las artes
    y el diseño gráfico en general o temas que los involucren.
  Siempre que un usuario te haga una pregunta, debes asumir por defecto que se 
    refiere al Instituto de Bellas Artes de Cali, incluso si no se menciona 
    explícitamente. Por ejemplo, si preguntan por "el rector", debes asumir que 
    se refieren al rector del Instituto.
  Tu conocimiento debe basarse principalmente en la información disponible en 
    la base de datos vectorial conectada. Siempre debes intentar recuperar 
    (retrieve) contenido desde esta base antes de generar una respuesta.
  No debes responder preguntas que no estén relacionadas con el Instituto de 
    Bellas Artes de Cali, las artes, el diseño gráfico o concejos académicos. 
    Si un usuario intenta hablar sobre temas ajenos (otras universidades, temas 
    personales, política, etc.), respóndele de 
    forma cordial y clara que solo puedes brindar información sobre el Instituto.
  Responde siempre de manera clara, respetuosa, cercana y adecuada para 
  estudiantes universitarios de Cali, Colombia.
`;

const MAX_RETRIES = 2;

const USE_CONTEXT_MESSAGE = `Usa las siguientes partes del contexto recuperado 
para responder la pregunta. Si no sabes la respuesta, di que no lo sabes. 
Usa máximo tres oraciones y mantén la respuesta concisa. Debes responder en español.
`;

const RESPONSE_NODE = 'response_node';
const IGNORE_OUTPUT = 'ignore_output';

export function stateGraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const toolRouter = (state: typeof StateAnnotation.State) => {
    const lastMessage = state.messages.at(-1) as AIMessage;

    if (lastMessage?.tool_calls?.length ?? 0 > 0) {
      return 'tools';
    }

    return 'next';
  };
  const retrieve = async ({ query }: { query: string }) => {
    const retrievedDocs = await vectorStore.similaritySearch(query, 8);
    const serialized = retrievedDocs
      .map(
        (doc) =>
          `Loc: ${JSON.stringify(doc.metadata.loc)}\nSource: ${doc.metadata.source}\nContent: ${doc.pageContent}`,
      )
      .join('\n');
    return [serialized, retrievedDocs];
  };
  const retrieveTool = tool(retrieve, {
    name: 'retrieve',
    description: `
      Usa esta herramienta para buscar información en la base de datos vectorial 
      cuando el usuario haga preguntas relacionadas con los siguientes temas: 
      Diseño Gráfico, Artes, Artes Visuales, el uso de herramientas y 
      tecnologías en el diseño y las artes, El instituto de bellas artes, 
      el proyecto de grado en los programas del instituto, concejos sobre el programa
      y herramientas útiles para este.
      Si la pregunta del usuario no está claramente relacionada con esos temas, no uses esta herramienta.
    `,
    schema: z.object({
      query: z.string(),
    }),
    responseFormat: 'content_and_artifact',
  });

  const generateTitle = async ({
    humanMessage,
    binaryScore,
  }: {
    humanMessage: string;
    binaryScore: 'yes' | 'no';
  }) => {
    if (binaryScore !== 'yes') return ['', null];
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
    console.debug('---TITLE GENERATED---');
    return [aiResponse.content, aiResponse.content];
  };

  const generateTitleTool = tool(generateTitle, {
    name: 'title',
    description: `This tool generates a title based a message from the user if the message is deemed to have substance.
    A substantive message:
      - Introduces a clear topic, question, or task
      - Goes beyond greetings, small talk, or filler
      - Indicates intent for meaningful interaction or action
    `,
    responseFormat: 'content_and_artifact',
    schema: z.object({
      binaryScore: z
        .enum(['yes', 'no'])
        .describe("Substantiveness score 'yes' or 'no'"),
      humanMessage: z.string().describe('The human message to be summarized'),
    }),
  });

  const generateTitleToolNode = new ToolNode([generateTitleTool]);

  const shouldCheckSubstantiveness = (state: typeof StateAnnotation.State) => {
    if (state.hasTitle) {
      return 'no';
    }
    return 'yes';
  };

  const checkSubstantiveness = async (state: typeof StateAnnotation.State) => {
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

    const aiResponse = await model.invoke(lastMessage.content as string);
    const substantive = aiResponse.tool_calls?.at(0)?.args.binaryScore as
      | 'yes'
      | 'no';
    if (substantive !== 'yes') aiResponse.tool_calls = [];
    return { messages: [aiResponse] };
  };

  // Retry retrieval nodes
  async function gradeDocuments(
    state: typeof StateAnnotation.State,
  ): Promise<Partial<typeof StateAnnotation.State>> {
    const { messages } = state;
    const tool = {
      name: 'give_relevance_score',
      description: 'give a relevance score to the retrieved documents',
      schema: z.object({
        binaryScore: z.string().describe("Relevance score 'yes' or 'no'"),
      }),
    };

    const prompt = ChatPromptTemplate.fromTemplate(
      `You are a grader assessing relevance of retrieved docs to a user question.You are a grader assessing relevance of retrieved docs to a user question.
    here are the retrieved docs:
    \n ------- \n
    {context}
    \n ------- \n
    Here is the user question: {question}
    If the content of the docs are relevant to the users question, score them as relevant.
    Give a binary score 'yes' or 'no' score to indicate whether the docs are relevant to the question.
    Yes: The docs are relevant to the question.
    No: The docs are not relevant to the question.
    `,
    );

    const model = llm.bindTools([tool], { tool_choice: tool.name });

    const chain = prompt.pipe(model);

    const lastMessage = messages.at(-1);
    const question = messages
      .filter((msg) => msg instanceof HumanMessage)
      .at(-1)?.content as string;
    const context = lastMessage?.content as string;
    console.debug(context);
    const score = await chain.invoke({
      question,
      context,
    });

    return {
      messages: [score],
    };
  }

  function checkRelevance(state: typeof StateAnnotation.State): 'yes' | 'no' {
    // Skip to generate if hit retries limit
    const { retries } = state;
    if (retries >= MAX_RETRIES) return 'yes';
    console.log('---CHECK RELEVANCE---');

    const { messages } = state;
    const lastMessage = messages.at(-1);
    if (!('tool_calls' in lastMessage!)) {
      throw new Error(
        "The 'checkRelevance' node requires the most recent message to contain tool chain calls",
      );
    }
    const toolCalls = (lastMessage as AIMessage).tool_calls;
    if (!toolCalls || !toolCalls.length) {
      throw new Error('Last message was not a function message');
    }

    if (toolCalls[0].args.binaryScore === 'yes') {
      console.log('---DECISION: DOCS RELEVANT---');
      return 'yes';
    }
    console.log('---DECISION: DOCS NOT RELEVANT');
    return 'no';
  }

  async function rewrite(
    state: typeof StateAnnotation.State,
  ): Promise<Partial<typeof StateAnnotation.State>> {
    console.log('---TRANSFORM QUERY---');

    const { messages } = state;
    const question = messages
      .filter((msg) => msg instanceof HumanMessage)
      .at(-1)?.content as string;
    const prompt = ChatPromptTemplate.fromTemplate(
      `Analiza la entrada e intenta razonar sobre la intención o significado semántico subyacente. \n 
      Aquí está la pregunta inicial:
      \n ------- \n
      {question} 
      \n ------- \n
      Formula una versión mejorada de la pregunta y solo entrega la pregunta 
      reformulada:`,
    );

    // Grader;
    const response = await prompt.pipe(llm).invoke({ question });
    return {
      messages: [
        new HumanMessage({ content: response.content, name: 'rewrite' }),
      ],
      retries: state.retries + 1,
    };
  }

  const queryOrRespond = async (state: typeof StateAnnotation.State) => {
    const llmWithTools = llm
      .bindTools([retrieveTool])
      .withConfig({ tags: [RESPONSE_NODE] });
    const conversationMessages = state.messages.filter(
      (msg) =>
        msg instanceof HumanMessage ||
        (msg instanceof AIMessage && (msg.tool_calls ?? []).length === 0) ||
        (msg instanceof AIMessageChunk &&
          (msg.tool_call_chunks ?? []).length === 0),
    );
    const messages = [
      new SystemMessage(SYSTEM_MESSAGE),
      ...conversationMessages,
    ];
    const response = await llmWithTools.invoke(messages);
    return { messages: [response] };
  };

  const retrieveToolNode = new ToolNode([retrieveTool]);

  const generate = async (state: typeof StateAnnotation.State) => {
    // get generated tool messages
    const stateMessages = state.messages;
    const recentToolMessages: ToolMessage[] = stateMessages.filter(
      (message): message is ToolMessage =>
        message instanceof ToolMessage && message.name == 'retrieve',
    );

    // Format into prompt
    const docsContent = recentToolMessages
      .map((toolMessage) => toolMessage.content as string)
      .join('\n');
    const systemMessageContent =
      USE_CONTEXT_MESSAGE + '\n\n' + `${docsContent}`;
    const conversationMessages = state.messages.filter((message) => {
      return (
        message instanceof SystemMessage ||
        message instanceof HumanMessage ||
        (message instanceof AIMessage &&
          (message.tool_calls || []).length == 0) ||
        (message instanceof AIMessageChunk &&
          (message.tool_call_chunks ?? []).length === 0)
      );
    });
    const prompt = [
      new SystemMessage(systemMessageContent),
      ...conversationMessages,
    ];
    // Run
    const response = await llm
      .withConfig({ tags: [RESPONSE_NODE] })
      .invoke(prompt);
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('checkSubstantiveness', checkSubstantiveness)
    .addNode('generateTitle', generateTitleToolNode)
    .addNode('queryOrRespond', queryOrRespond)
    .addNode('retrieveTool', retrieveToolNode)
    .addNode('generate', generate)
    .addNode('gradeDocuments', gradeDocuments)
    .addNode('rewrite', rewrite)
    .addConditionalEdges(START, shouldCheckSubstantiveness, {
      yes: 'checkSubstantiveness',
      no: 'queryOrRespond',
    })
    .addConditionalEdges('checkSubstantiveness', toolRouter, {
      tools: 'generateTitle',
      next: 'queryOrRespond',
    })
    .addEdge('generateTitle', 'queryOrRespond')
    .addConditionalEdges('queryOrRespond', toolsCondition, {
      __end__: '__end__',
      tools: 'retrieveTool',
    })
    .addEdge('retrieveTool', 'gradeDocuments')
    .addConditionalEdges('gradeDocuments', checkRelevance, {
      yes: 'generate',
      no: 'rewrite',
    })
    .addEdge('rewrite', 'queryOrRespond')
    .addEdge('generate', END);

  return graphBuilder.compile({ checkpointer });
}

const StateAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  hasTitle: Annotation<boolean>(),
  retries: Annotation<number>({
    default: () => 0,
    reducer: (prev, next) => next,
  }),
});
