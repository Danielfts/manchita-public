import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from './config/configuration';
import { TransformResponseInterceptor } from './interceptors/response.interceptor';
import { ValidationPipe } from '@nestjs/common';
import { NotFoundFilter } from './filters/not-found.filter';
import * as fs from 'fs';
import { ActivityLoggingInterceptor } from './interceptors/activity-logging.interceptor';

async function bootstrap() {
  const httpsOptions = {
    key: fs.readFileSync(
      process.env.HTTPS_KEY_PATH || '/etc/ssl/private/server.key',
    ),
    cert: fs.readFileSync(
      process.env.HTTPS_CERT_PATH || '/etc/ssl/certs/server.crt',
    ),
  };
  const app = await NestFactory.create(AppModule, { httpsOptions });
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new NotFoundFilter());
  app.enableCors({
    origin: 'http://localhost:4200',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });
  const configService: ConfigService<IConfiguration> = app.get(ConfigService);
  const port = configService.get('port', { infer: true })!;
  await app.listen(port);
}
void bootstrap();
