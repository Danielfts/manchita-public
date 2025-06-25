import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import {
  DistanceStrategy,
  PGVectorStore,
  PGVectorStoreArgs,
} from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  isAIMessage,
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
import {
  createReactAgent,
  ToolNode,
  toolsCondition,
} from '@langchain/langgraph/prebuilt';
import {
  AzureChatOpenAI,
  AzureOpenAIEmbeddings,
  AzureOpenAIInput,
} from '@langchain/openai';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as pg from 'pg';
import { PoolConfig } from 'pg';
import { concatMap, delay, Observable, of } from 'rxjs';
import { IConfiguration } from 'src/config/configuration';
import { z } from 'zod';

interface AzureConfig {
  azureOpenAIApiDeploymentName: string;
  azureOpenAIApiKey: string;
  azureOpenAIApiInstanceName: string;
  azureOpenAIApiVersion: string;
  azureOpenAIEndpoint: string;
  azureOpenAIApiEmbeddingsDeploymentName: string;
}

@Injectable()
export class LlmService {
  private readonly azureConfig: AzureConfig;
  private readonly dbConfig: PoolConfig;
  private readonly documentsPath: string;
  private readonly documentIndexPath: string;
  private readonly azureOpenAiCompletionParameters: AzureOpenAIInput;
  private readonly azureOpenAiEmbeddingsParameters: AzureOpenAIInput;
  private llm: AzureChatOpenAI;
  private embeddings;
  private vectorStore: PGVectorStore | null = null;
  private checkPointer;
  private pgPool;
  private graph;
  private agentGraph;

  constructor(private configService: ConfigService<IConfiguration>) {
    this.azureConfig = this.configService.get('azureOpenAI', { infer: true })!;
    const dbConfig = this.configService.get('database', { infer: true })!;
    this.dbConfig = dbConfig;
    this.documentsPath = this.configService.get('documentsPath', {
      infer: true,
    })!;
    this.documentIndexPath = this.configService.get('documentIndexPath')!;
    this.azureOpenAiCompletionParameters = {
      azureOpenAIApiKey: this.azureConfig.azureOpenAIApiKey,
      azureOpenAIEndpoint: this.azureConfig.azureOpenAIEndpoint,
      azureOpenAIApiVersion: this.azureConfig.azureOpenAIApiVersion,
      azureOpenAIApiDeploymentName:
        this.azureConfig.azureOpenAIApiDeploymentName,
    };
    this.azureOpenAiEmbeddingsParameters = {
      azureOpenAIApiKey: this.azureConfig.azureOpenAIApiKey,
      azureOpenAIApiDeploymentName:
        this.azureConfig.azureOpenAIApiEmbeddingsDeploymentName,
      azureOpenAIApiInstanceName: this.azureConfig.azureOpenAIApiInstanceName,
      azureOpenAIApiVersion: this.azureConfig.azureOpenAIApiVersion,
    };
    this.llm = new AzureChatOpenAI(this.azureOpenAiCompletionParameters);
    this.embeddings = new AzureOpenAIEmbeddings(
      this.azureOpenAiEmbeddingsParameters,
    );
    const poolConfig = {
      type: 'postgres',
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.username,
      password: dbConfig.password,
      database: dbConfig.database,
    } as PoolConfig;
    this.pgPool = new pg.Pool(poolConfig);
    const config: PGVectorStoreArgs = {
      pool: this.pgPool,
      tableName: 'vector_store',
      columns: {
        idColumnName: 'id',
        vectorColumnName: 'vector',
        contentColumnName: 'content',
        metadataColumnName: 'metadata',
      },
      // supported distance strategies: cosine (default), innerProduct, or euclidean
      distanceStrategy: 'cosine' as DistanceStrategy,
    };
    this.checkPointer = new PostgresSaver(this.pgPool);
    this.checkPointer
      .setup()
      .then(() => console.debug('Checkpointer set up properly'))
      .catch(() => console.debug('Error seting up checkpointer'));
    this.vectorStore = new PGVectorStore(this.embeddings, config);
    this.vectorStore
      .ensureTableInDatabase(1536)
      .then(() => console.debug('Vector store set up correctly'))
      .catch(() => console.error('Error seting up Vector store'));
    this.graph = this.graphBuilder.compile({ checkpointer: this.checkPointer });
    this.agentGraph = createReactAgent({
      llm: this.llm,
      tools: [this.retrieve],
      checkpointer: this.checkPointer,
    });
  }

  private getIsReady() {
    if (this.vectorStore === null)
      throw new ConflictException('Vector store is not ready');
    return true;
  }

  public async loadDocuments() {
    this.getIsReady();
    const isEmpty = false;
    if (!isEmpty) {
      try {
        await this.vectorStore!.delete({ filter: {} });
        console.debug('Deleted vector store');
      } catch (error) {
        console.error('Could not delete documents');
        // this.vectorStore = new MemoryVectorStore(this.embeddings);
        throw new InternalServerErrorException('Could not reset Vector Store');
      }
    }
    const fileList: string[] = JSON.parse(
      fs.readFileSync(this.documentIndexPath, 'utf8'),
    );
    console.debug(fileList);
    const loadPromises = [];
    for (const file of fileList) {
      const filePath = path.join(this.documentsPath, file);
      const loader = new PDFLoader(filePath); // TODO currently only supports pdf docs
      const load = loader.load();
      loadPromises.push(load);
    }
    const loadedDocuments = await Promise.all(loadPromises);
    console.debug(loadedDocuments[0][0]);
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 220, // TODO find optimal values, this are arbitrary for now
    });
    for (const docList of loadedDocuments) {
      const allSplits = await splitter.splitDocuments(docList);
      await this.vectorStore!.addDocuments(allSplits);
    }
  }

  private retrieveSchema = z.object({
    query: z.string(),
  });

  private retrieve = tool(
    async ({ query }) => {
      const retrievedDocs = await this.vectorStore!.similaritySearch(query, 4);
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
      schema: this.retrieveSchema,
      responseFormat: 'content_and_artifact',
    },
  );

  // Step 1: Generate an AIMessage that may include a tool-call to be sent.

  private queryOrRespond = async (state: typeof MessagesAnnotation.State) => {
    const llmWithTools = this.llm.bindTools([this.retrieve]);
    const response = await llmWithTools.invoke(state.messages);
    return { messages: [response] };
  };

  // Step 2: execute the retrieval
  private tools = new ToolNode([this.retrieve]);

  // Step 3: Generate a response using the retrieved content
  private generate = async (state: typeof MessagesAnnotation.State) => {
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
    const response = await this.llm.invoke(prompt);
    return { messages: [response] };
  };

  private graphBuilder = new StateGraph(MessagesAnnotation)
    .addNode('queryOrRespond', this.queryOrRespond)
    .addNode('tools', this.tools)
    .addNode('generate', this.generate)
    .addEdge(START, 'queryOrRespond')
    .addConditionalEdges('queryOrRespond', toolsCondition, {
      __end__: '__end__',
      tools: 'tools',
    })
    .addEdge('tools', 'generate')
    .addEdge('generate', END);

  private prettyPrint = (message: BaseMessage) => {
    let txt = `[${message.getType()}]: ${message.content}`;
    if ((isAIMessage(message) && message.tool_calls?.length) || 0 > 0) {
      const tool_calls = (message as AIMessage)?.tool_calls
        ?.map((tc) => {
          return `- ${tc.name}(${JSON.stringify(tc.args)})`;
        })
        .join('\n');
      txt += `\nTools: \n${tool_calls}`;
    }
    console.debug(txt);
  };

  public invoke = async (
    message: string,
    chatId: string,
    agent: boolean = true,
  ): Promise<Observable<{ content: string; type: string }>> => {
    this.getIsReady();
    const humanMessage = { messages: [{ role: 'user', content: message }] };
    const graph = agent ? this.agentGraph : this.graph;
    const stream = await graph.stream(humanMessage, {
      streamMode: 'values',
      configurable: { thread_id: chatId },
    });
    const streamObservable = new Observable<unknown>((observer) => {
      (async () => {
        try {
          for await (const step of stream) {
            const lastMessage: BaseMessage =
              step.messages[step.messages.length - 1];
            this.prettyPrint(lastMessage);
            observer.next({
              content: lastMessage.content,
              type: lastMessage.getType(),
            });
          }
          observer.complete();
        } catch (error) {
          observer.error(error);
        }
      })();
    });
    return streamObservable as Observable<{ content: string; type: string }>;
  };

  public async dummyInvoke(message: string, chatId: string) {
    const messages = [
      {
        content: message,
        type: 'human',
      },
      {
        content: `Echo: ${message}`,
        type: 'ai',
      },
    ];
    const streamObservable = of(...messages).pipe(
      concatMap((value, index) => of(value).pipe(delay(500))),
    );

    return streamObservable;
  }

  public async getGraphImage() {
    const graphToDraw = await this.graph.getGraphAsync();
    const mermaidGraph: string = graphToDraw.drawMermaid();
    return mermaidGraph;
  }
}
