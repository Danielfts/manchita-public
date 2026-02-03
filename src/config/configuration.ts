import * as joi from 'joi';
import { AzureOpenAIInput } from '@langchain/openai';

interface IConfiguration {
  nodeEnv: string;
  port: number;
  database: {
    type: 'postgres';
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
  };
  jwt: {
    secret: string;
    expiration: string;
  };
  bootstrap: { rootPassword: string };
  azureOpenAI: AzureOpenAIInput;
  webAppPath: string;
  documentsPath: string;
  documentIndexPath: string;
}

export default (): IConfiguration => ({
  nodeEnv: process.env.NODE_ENV!,
  port: parseInt(process.env.PORT!, 10),
  database: {
    type: 'postgres',
    host: process.env.DB_HOST!,
    port: parseInt(process.env.DB_PORT!, 10),
    username: process.env.DB_USERNAME!,
    password: process.env.DB_PASSWORD!,
    database: process.env.DB_NAME!,
  },
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiration: process.env.JWT_EXPIRATION!,
  },
  bootstrap: { rootPassword: process.env.ROOT_PASSWORD! },
  azureOpenAI: {
    azureOpenAIApiDeploymentName: process.env.AZURE_OPENAI_API_DEPLOYMENT_NAME!,
    azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY!,
    azureOpenAIApiInstanceName: process.env.AZURE_OPENAI_API_INSTANCE_NAME!,
    azureOpenAIApiVersion: process.env.AZURE_OPENAI_API_VERSION!,
    azureOpenAIEndpoint: process.env.AZURE_OPENAI_API_ENDPOINT!,
    azureOpenAIApiEmbeddingsDeploymentName:
      process.env.AZURE_OPENAI_API_EMBEDDINGS_DEPLOYMENT_NAME!,
  },
  webAppPath: process.env.WEB_APP_PATH!,
  documentsPath: process.env.DOCUMENTS_PATH!,
  documentIndexPath: process.env.DOCUMENT_INDEX_PATH!,
});

const schema = joi.object({
  NODE_ENV: joi
    .string()
    .valid('development', 'production')
    .default('development'),
  PORT: joi.number().default(3000),
  DB_HOST: joi.string().required(),
  DB_PORT: joi.number().default(5432),
  DB_USERNAME: joi.string().required(),
  DB_PASSWORD: joi.string().required(),
  DB_NAME: joi.string().required(),
  AZURE_OPENAI_API_KEY: joi.string().required(),
  AZURE_OPENAI_API_DEPLOYMENT_NAME: joi.string().required(),
  AZURE_OPENAI_API_INSTANCE_NAME: joi.string().required(),
  AZURE_OPENAI_API_VERSION: joi.string().required(),
  AZURE_OPENAI_API_ENDPOINT: joi.string().required(),
  AZURE_OPENAI_API_EMBEDDINGS_DEPLOYMENT_NAME: joi.string().required(),
  JWT_SECRET: joi.string().required(),
  ROOT_PASSWORD: joi.string().required(),
  JWT_EXPIRATION: joi.string().default('1h'),
  WEB_APP_PATH: joi.string().required(),
  DOCUMENTS_PATH: joi.string().required(),
  DOCUMENT_INDEX_PATH: joi.string().required(),
});

export { schema, IConfiguration };
