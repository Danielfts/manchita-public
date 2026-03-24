import { DocxLoader } from '@langchain/community/document_loaders/fs/docx';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { Document } from '@langchain/core/documents';
import {
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import {
  concatMap,
  delay,
  filter,
  map,
  mergeMap,
  Observable,
  of,
  share,
} from 'rxjs';
import { IConfiguration } from 'src/config/configuration';
import FileExtension from './file-extensions';
import { stateGraphFactory } from './graphs/custom-agents';
import { getLlmComponents } from './graphs/llm';
import { plainToInstance } from 'class-transformer';
import { FileListDto } from './file-list.dto';
import { validateSync } from 'class-validator';
import { DocumentListDto } from './document-list.dto';
import { Interaction } from 'src/chats/dto/interaction';
import { ReactionType } from 'src/chats/dto/reaction.dto';
import { scriptReader } from './graphs/script-reader';
import { Command } from '@langchain/langgraph';
import { RESPONSE_NODE } from './graphs/tags';
import { chapter1GraphFactory } from './graphs/gamified-graphs/ch1-graph';
import { chapter2GraphFactory } from './graphs/gamified-graphs/ch2-graph';
import { chapter3GraphFactory } from './graphs/gamified-graphs/ch3-graph';
import { chapter4GraphFactory } from './graphs/gamified-graphs/ch4-graph';
import { chapter5GraphFactory } from './graphs/gamified-graphs/ch5-graph';
import { chapter6GraphFactory } from './graphs/gamified-graphs/ch6-graph';
import { chapter7GraphFactory } from './graphs/gamified-graphs/ch7-graph';
import { chapter8GraphFactory } from './graphs/gamified-graphs/ch8-graph';
import { chapter9GraphFactory } from './graphs/gamified-graphs/ch9-graph';
import { chapter10GraphFactory } from './graphs/gamified-graphs/ch10-graph';

export type ChapterCompleteEvent = {
  type: 'COMPLETE';
  journalData: Record<string, unknown> | null;
};

@Injectable()
export class LlmService {
  private readonly documentsPath: string;
  private readonly documentIndexPath: string;
  private qnaGraph;
  private gamifiedGraphs: Map<number, any> = new Map();
  private vectorStore: PGVectorStore;

  constructor(private configService: ConfigService<IConfiguration>) {
    const azureConfig = this.configService.get('azureOpenAI', { infer: true })!;
    const dbConfig = this.configService.get('database', { infer: true })!;

    this.documentsPath = this.configService.get('documentsPath', {
      infer: true,
    })!;
    this.documentIndexPath = this.configService.get('documentIndexPath')!;
    const { llm, checkPointer, vectorStore } = getLlmComponents(azureConfig, {
      host: dbConfig.host,
      database: dbConfig.database,
      user: dbConfig.username,
      password: dbConfig.password,
      port: dbConfig.port,
    });
    checkPointer
      .setup()
      .then(() => console.debug('Checkpointer set up properly'))
      .catch(() => console.debug('Error seting up checkpointer'));
    this.vectorStore = vectorStore;
    this.vectorStore
      .ensureTableInDatabase(1536)
      .then(() => console.debug('Vector store set up correctly'))
      .catch(() => console.error('Error seting up Vector store'));
    const graph = stateGraphFactory(llm, vectorStore, checkPointer);
    this.qnaGraph = graph;
    const graphFactories = [
      chapter1GraphFactory,
      chapter2GraphFactory,
      chapter3GraphFactory,
      chapter4GraphFactory,
      chapter5GraphFactory,
      chapter6GraphFactory,
      chapter7GraphFactory,
      chapter8GraphFactory,
      chapter9GraphFactory,
      chapter10GraphFactory,
    ];
    const graphs = graphFactories.map((gf) =>
      gf(llm, vectorStore, checkPointer),
    );
    graphs.forEach((item, index) => this.gamifiedGraphs.set(index + 1, item));
  }

  private getIsReady() {
    if (this.vectorStore === null)
      throw new ConflictException('Vector store is not ready');
    return true;
  }

  public async loadDocuments() {
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });
    this.getIsReady();
    const isEmpty = false;
    if (!isEmpty) {
      try {
        await this.vectorStore.delete({ filter: {} });
        console.debug('Deleted vector store');
      } catch (error) {
        console.error('Could not delete documents', error);
        throw new InternalServerErrorException('Could not reset Vector Store');
      }
    }
    const fileListRaw: unknown = JSON.parse(
      fs.readFileSync(this.documentIndexPath, 'utf8'),
    );
    const fileList = plainToInstance(FileListDto, { files: fileListRaw });
    const errors = validateSync(fileList);

    if (errors.length > 0) {
      console.error('Invalid file list format:', errors);
      throw new InternalServerErrorException(
        'Invalid file list format in index file',
      );
    }
    console.debug(fileList);
    const loadPromises: Promise<Document[]>[] = [];
    for (const file of fileList.files) {
      const filePath = path.join(this.documentsPath, file);
      const fileExtension = file.split('.').pop();
      switch (fileExtension) {
        case FileExtension.PDF: {
          const pdfLoader = new PDFLoader(filePath);
          const load = pdfLoader
            .load()
            .then((docs) => splitter.splitDocuments(docs));
          loadPromises.push(load);
          break;
        }
        case FileExtension.DOCX: {
          const wordLoader = new DocxLoader(filePath);
          const load = wordLoader
            .load()
            .then((docs) => splitter.splitDocuments(docs));
          loadPromises.push(load);
          break;
        }
        case FileExtension.JSON: {
          // Load pre-formatted documents
          const documentListRaw: unknown = JSON.parse(
            fs.readFileSync(filePath, 'utf-8'),
          );
          const documentList = plainToInstance(DocumentListDto, {
            documents: documentListRaw,
          });
          const errors = validateSync(documentList);
          if (errors.length > 0) {
            console.error('Invalid file list format:', errors);
            throw new InternalServerErrorException(
              'Invalid file list format in index file',
            );
          }
          const documents = documentList.documents.map(
            (doc) =>
              new Document({
                pageContent: doc['pageContent'],
                metadata: doc.metadata,
              }),
          );
          loadPromises.push(Promise.resolve(documents));
          break;
        }
        case FileExtension.XLSX: {
          break;
        }

        default: {
          break;
        }
      }
    }
    const loadedDocuments = await Promise.all(loadPromises);
    await this.vectorStore.addDocuments(loadedDocuments.flat());
    console.debug(loadedDocuments[0][0]);
  }

  public invokeQnA = async (
    message: string,
    chatId: string,
    hasTitle: boolean = false,
  ) => {
    this.getIsReady();
    const humanMessage = {
      messages: [new HumanMessage({ content: message })],
      hasTitle: hasTitle,
    };
    const graph = this.qnaGraph;
    const stream = await graph.stream(humanMessage, {
      streamMode: ['values', 'messages'],
      configurable: { thread_id: chatId },
    });
    const originalStream = new Observable((observer) => {
      const process = async () => {
        try {
          for await (const step of stream) {
            observer.next(step);
          }
          observer.complete();
        } catch (error) {
          observer.error(error);
          console.error(error);
        }
      };
      void process();
    });
    const streamedMessageIds = new Set<string>();
    const streamObservable = originalStream.pipe(
      filter((value) => {
        const [stepType, stepData] = value as any;
        if (stepType === 'values') {
          const lastMessage: BaseMessage = stepData['messages'].at(-1)!;
          if (
            lastMessage instanceof HumanMessage &&
            lastMessage.name === 'rewrite'
          )
            return false;
          if (streamedMessageIds.has(lastMessage.id!)) return false;
        } else if (stepType === 'messages') {
          const [chunk, metadata] = stepData;
          if (
            !(
              AIMessageChunk.isInstance(chunk) &&
              metadata.tags.includes(RESPONSE_NODE)
            )
          )
            return false;
        }
        return true;
      }),
      map((value) => {
        const [stepType, stepData] = value as any;
        if (stepType === 'values') {
          const messages = stepData['messages'];
          const lastMessage: BaseMessage = messages.at(-1)!;
          let artifact: Document[] | undefined = undefined;
          if (
            lastMessage instanceof ToolMessage &&
            lastMessage.name === 'retrieve'
          ) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            artifact = lastMessage.artifact;
          }
          streamedMessageIds.add(lastMessage.id || '');
          return {
            id: lastMessage.id,
            name: lastMessage.name,
            content: lastMessage.content,
            type: lastMessage.getType(),
            artifact,
            reaction: ReactionType.NONE,
          };
        } else if (stepType === 'messages') {
          const [chunk, metadata] = stepData;
          return {
            id: chunk.id,
            name: '',
            content: chunk.content,
            type: 'ai-chunk',
            reaction: ReactionType.NONE,
          };
        }
      }),
    );
    return streamObservable as Observable<Interaction>;
  };

  public invokeAutoGenerate = async (threadContext: string, chatId: string) => {
    this.getIsReady();
    const systemPrompt = `You are a helpful assistant. Based on the conversation context provided below, generate an appropriate, brief, and natural next user message. The message should be contextually relevant and ready to be sent.

Conversation context:
${threadContext}

Generate only the user message text, nothing else.`;

    const humanMessage = {
      messages: [new HumanMessage({ content: systemPrompt })],
      hasTitle: false,
    };
    const graph = this.qnaGraph;
    const stream = await graph.stream(humanMessage, {
      streamMode: ['values', 'messages'],
      configurable: { thread_id: chatId },
    });
    const originalStream = new Observable((observer) => {
      const process = async () => {
        try {
          for await (const step of stream) {
            observer.next(step);
          }
          observer.complete();
        } catch (error) {
          observer.error(error);
          console.error(error);
        }
      };
      void process();
    });
    const streamedMessageIds = new Set<string>();
    const streamObservable = originalStream.pipe(
      filter((value) => {
        const [stepType, stepData] = value as any;
        if (stepType === 'values') {
          const lastMessage: BaseMessage = stepData['messages'].at(-1)!;
          if (
            lastMessage instanceof HumanMessage &&
            lastMessage.name === 'rewrite'
          )
            return false;
          if (streamedMessageIds.has(lastMessage.id!)) return false;
        } else if (stepType === 'messages') {
          const [chunk, metadata] = stepData;
          if (
            !(
              AIMessageChunk.isInstance(chunk) &&
              metadata.tags.includes(RESPONSE_NODE)
            )
          )
            return false;
        }
        return true;
      }),
      map((value) => {
        const [stepType, stepData] = value as any;
        if (stepType === 'values') {
          const messages = stepData['messages'];
          const lastMessage: BaseMessage = messages.at(-1)!;
          let artifact: Document[] | undefined = undefined;
          if (
            lastMessage instanceof ToolMessage &&
            lastMessage.name === 'retrieve'
          ) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            artifact = lastMessage.artifact;
          }
          streamedMessageIds.add(lastMessage.id || '');
          return {
            id: lastMessage.id,
            name: lastMessage.name,
            content: lastMessage.content,
            type: lastMessage.getType(),
            artifact,
            reaction: ReactionType.NONE,
          };
        } else if (stepType === 'messages') {
          const [chunk, metadata] = stepData;
          return {
            id: chunk.id,
            name: '',
            content: chunk.content,
            type: 'ai-chunk',
            reaction: ReactionType.NONE,
          };
        }
      }),
    );
    return streamObservable as Observable<Interaction>;
  };

  public invokeGamified = async (
    message: string,
    gameId: string,
    chapterIndex: number,
    username: string,
    resume: boolean,
  ) => {
    this.getIsReady();
    const graph = this.gamifiedGraphs.get(chapterIndex);
    const initialState = {
      messages:
        message.trim().length > 0
          ? [new HumanMessage({ content: message })]
          : [],
      username,
    };
    const stream = resume
      ? await graph.stream(new Command({ resume: message }), {
          streamMode: ['messages', 'values', 'updates', 'custom'],
          configurable: { thread_id: gameId },
        })
      : await graph.stream(initialState, {
          streamMode: ['messages', 'values', 'updates', 'custom'],
          configurable: { thread_id: gameId },
        });
    const originalStream$ = new Observable((observer) => {
      const process = async () => {
        try {
          for await (const step of stream) {
            if (step[0] == 'updates' && step[1].__interrupt__) {
              console.debug(step[1].__interrupt__);
            } else {
              observer.next(step);
            }
          }
          observer.complete();
        } catch (error) {
          console.error(error);
          observer.error(error);
        }
      };
      void process();
    }).pipe(
      filter((value) => {
        const [stepType, stepData] = value as any;
        if (stepType === 'messages') {
          const [chunk, metadata] = stepData;
          if (
            !(
              AIMessageChunk.isInstance(chunk) &&
              metadata.tags.includes(RESPONSE_NODE)
            )
          )
            return false;
        }
        return true;
      }),
      share(),
    );
    const streamObservable$ = originalStream$.pipe(
      map((data) => {
        const [stepType, stepData] = data as any;
        if (stepType == 'messages') {
          const [chunk, metadata] = stepData;
          return {
            id: chunk.id,
            name: '',
            content: chunk.content,
            type: 'ai-chunk',
            reaction: ReactionType.NONE,
          };
        } else if (stepType == 'values') {
          // const { messages } = stepData;
          // const message: BaseMessage = messages.at(-1)!;
          // return {
          //   id: message.id,
          //   name: '',
          //   content: message.content,
          //   type: message.getType(),
          //   reaction: ReactionType.NONE,
          // };
          return null;
        } else if (stepType == 'custom') {
          console.debug(stepData);
          if (stepData.chapter_complete) {
            return {
              type: 'COMPLETE' as const,
              journalData: (stepData.journalData ?? null) as Record<
                string,
                unknown
              > | null,
            };
          }
          return null;
        } else {
          // updates
          const update = Object.values(stepData)[0] as Record<string, any>;
          if (update.messages === undefined) return null;
          const { messages } = update;
          return messages.map((message: BaseMessage) => {
            return {
              id: message.id,
              name: '',
              content: message.content,
              type: message.getType(),
              reaction: ReactionType.NONE,
            };
          });
        }
      }),
      filter((data) => {
        return data !== null;
      }),
      mergeMap((value) => (Array.isArray(value) ? value : [value])),
    );

    return streamObservable$ as Observable<Interaction | ChapterCompleteEvent>;
  };

  public invokeScript(lines: string[], index?: number) {
    return scriptReader(lines, index).pipe(
      map((data) => {
        return {
          id: data.id,
          name: '',
          content: data.content,
          type: 'ai-chunk',
          reaction: ReactionType.NONE,
        };
      }),
    );
  }

  public dummyInvoke = (
    message: string,
    _chatId: string,
    _hasTitle: boolean = false,
    _agent: boolean = false,
  ) => {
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
      concatMap((value, _index) => of(value).pipe(delay(500))),
    );
    return Promise.resolve(streamObservable) as Promise<
      Observable<Interaction>
    >;
  };

  public async getGraphImage() {
    const graphToDraw = await this.qnaGraph.getGraphAsync();
    const mermaidGraph: string = graphToDraw.drawMermaid();
    return mermaidGraph;
  }

  public async getChapterGraphImage(chapterIndex: number) {
    const graph = this.gamifiedGraphs.get(chapterIndex);
    if (!graph) {
      return null;
    }
    const graphToDraw = await graph.getGraphAsync();
    const mermaidGraph: string = graphToDraw.drawMermaid();
    return mermaidGraph;
  }
}
