import * as joi from 'joi';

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
  azureOpenAI: Record<string, unknown>;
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
  azureOpenAI: {},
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
});

export { schema, IConfiguration };
