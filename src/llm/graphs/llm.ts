import {
  DistanceStrategy,
  PGVectorStore,
  PGVectorStoreArgs,
} from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import {
  AzureChatOpenAI,
  AzureOpenAIEmbeddings,
  AzureOpenAIInput,
} from '@langchain/openai';
import { PoolConfig, Pool } from 'pg';

export function llmFactory(llmConfig: AzureOpenAIInput) {
  const completionsLlmConfig: AzureOpenAIInput = {
    azureOpenAIApiKey: llmConfig.azureOpenAIApiKey,
    azureOpenAIEndpoint: llmConfig.azureOpenAIEndpoint,
    azureOpenAIApiVersion: llmConfig.azureOpenAIApiVersion,
    azureOpenAIApiDeploymentName: llmConfig.azureOpenAIApiDeploymentName,
    azureOpenAIApiCompletionsDeploymentName:
      llmConfig.azureOpenAIApiDeploymentName,
  };
  return new AzureChatOpenAI({
    ...completionsLlmConfig,
    temperature: 0.2,
    model: 'gpt-4o-mini',
  });
}

export function embeddingsFactory(llmConfig: AzureOpenAIInput) {
  const azureOpenAiEmbeddingsParameters: AzureOpenAIInput = {
    azureOpenAIApiKey: llmConfig.azureOpenAIApiKey,
    azureOpenAIApiEmbeddingsDeploymentName:
      llmConfig.azureOpenAIApiEmbeddingsDeploymentName,
    azureOpenAIApiInstanceName: llmConfig.azureOpenAIApiInstanceName,
    azureOpenAIApiVersion: llmConfig.azureOpenAIApiVersion,
  };
  return new AzureOpenAIEmbeddings(azureOpenAiEmbeddingsParameters);
}

export function checkPointerFactory(dbPool: Pool) {
  return new PostgresSaver(dbPool);
}

export function vectorStoreFactory(
  embeddings: AzureOpenAIEmbeddings,
  dbPool: Pool,
) {
  const config: PGVectorStoreArgs = {
    pool: dbPool,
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
  return new PGVectorStore(embeddings, config);
}

export function getLlmComponents(
  llmConfig: AzureOpenAIInput,
  dbConfig: PoolConfig,
) {
  const llm = llmFactory(llmConfig);
  const embeddings = embeddingsFactory(llmConfig);
  const pool = new Pool(dbConfig);
  const checkPointer = checkPointerFactory(pool);
  const vectorStore = vectorStoreFactory(embeddings, pool);
  return {
    llm,
    embeddings,
    checkPointer,
    vectorStore,
  };
}
