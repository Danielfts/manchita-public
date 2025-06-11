import {
  AzureChatOpenAI,
  AzureOpenAIEmbeddings,
  AzureOpenAIInput,
} from '@langchain/openai';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from 'src/config/configuration';
import { MemoryVectorStore } from 'langchain/vectorstores/memory';
import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { MemorySaver } from '@langchain/langgraph';
import * as fs from 'fs';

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
  private readonly documentsPath: string;
  private readonly documentIndexPath: string;
  private readonly azureOpenAiO4Parameters: AzureOpenAIInput;
  private readonly azureOpenAiEmbeddingsParameters: AzureOpenAIInput;
  private llm: AzureChatOpenAI;
  private embeddings;
  private vectorStore;
  private checkPointer;

  constructor(private configService: ConfigService<IConfiguration>) {
    this.azureConfig = this.configService.get('azureOpenAI', { infer: true })!;
    this.documentsPath = this.configService.get('documentsPath', {
      infer: true,
    })!;
    this.documentIndexPath = this.configService.get('documentIndexPath')!;
    this.azureOpenAiO4Parameters = {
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
    this.llm = new AzureChatOpenAI(this.azureOpenAiO4Parameters);
    this.embeddings = new AzureOpenAIEmbeddings(
      this.azureOpenAiEmbeddingsParameters,
    );
    this.vectorStore = new MemoryVectorStore(this.embeddings);
    this.checkPointer = new MemorySaver();
  }

  async loadDocuments() {
    const fileList: string[] = JSON.parse(
      fs.readFileSync(this.documentIndexPath, 'utf8'),
    );
    console.debug(fileList);
  }
}
