import { DocxLoader } from '@langchain/community/document_loaders/fs/docx';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { Document } from '@langchain/core/documents';
import {
  AIMessage,
  BaseMessage,
  isAIMessage,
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
import { concatMap, delay, Observable, of } from 'rxjs';
import { IConfiguration } from 'src/config/configuration';
import FileExtension from './file-extensions';
import { stateGraphFactory } from './graphs/custom-agents';
import { getLlmComponents } from './graphs/llm';
import { reactAgentFactory } from './graphs/react-agent';

@Injectable()
export class LlmService {
  private readonly documentsPath: string;
  private readonly documentIndexPath: string;
  private graph;
  private agentGraph;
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
    this.graph = graph;
    this.agentGraph = reactAgentFactory(llm, vectorStore, checkPointer);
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
        throw new InternalServerErrorException('Could not reset Vector Store');
      }
    }
    const fileList: string[] = JSON.parse(
      fs.readFileSync(this.documentIndexPath, 'utf8'),
    );
    console.debug(fileList);
    const loadPromises: Promise<Document[]>[] = [];
    for (const file of fileList) {
      const filePath = path.join(this.documentsPath, file);
      const fileExtension = file.split('.').pop();
      switch (fileExtension) {
        case FileExtension.PDF: {
          const pdfLoader = new PDFLoader(filePath);
          const load = pdfLoader.load();
          loadPromises.push(load);
          break;
        }
        case FileExtension.DOCX: {
          const wordLoader = new DocxLoader(filePath);
          const load = wordLoader.load();
          loadPromises.push(load);
          break;
        }
        case FileExtension.JSON: {
          // Load pre-formatted documents
          const documentList: Document[] = JSON.parse(
            fs.readFileSync(filePath, 'utf-8'),
          );
          const documents = documentList.map(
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

  public invoke = async (
    message: string,
    chatId: string,
    agent: boolean = false,
  ): Promise<
    Observable<{
      content: string;
      type: string;
      name: string;
      artifact: object;
    }>
  > => {
    this.getIsReady();
    const humanMessage = { messages: [{ role: 'user', content: message }] };
    const graph = agent ? this.agentGraph : this.graph;
    const stream = await graph.stream(humanMessage, {
      streamMode: 'values',
      configurable: { thread_id: chatId },
    });
    const streamObservable = new Observable<unknown>((observer) => {
      const streamedMessageIds = new Set();
      (async () => {
        try {
          for await (const step of stream) {
            const lastMessage: BaseMessage =
              step.messages[step.messages.length - 1];
            if (streamedMessageIds.has(lastMessage.id)) continue;
            const type =
              lastMessage.name === 'title' ? 'title' : lastMessage.getType();
            let artifact: Document[] | undefined = undefined;
            if (
              lastMessage instanceof ToolMessage &&
              lastMessage.name === 'retrieve'
            )
              artifact = lastMessage.artifact;
            observer.next({
              name: lastMessage.name,
              content: lastMessage.content,
              type: type,
              artifact,
            });
            streamedMessageIds.add(lastMessage.id);
          }
          observer.complete();
        } catch (error) {
          observer.error(error);
        }
      })();
    });
    return streamObservable as Observable<{
      content: string;
      type: string;
      name: string;
      artifact: object;
    }>;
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
