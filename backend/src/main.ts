import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { IConfiguration } from './config/configuration';
import { ValidationPipe } from '@nestjs/common';
import { NotFoundFilter } from './filters/not-found.filter';
import * as fs from 'fs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new NotFoundFilter());
  app.enableCors({
    origin: [process.env.ALLOWED_ORIGIN || 'http://localhost:4200'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Lets a cross-origin frontend read the file name of a report download.
    exposedHeaders: ['Content-Disposition'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  const configService: ConfigService<IConfiguration> = app.get(ConfigService);
  const port = configService.get('port', { infer: true })!;
  await app.listen(port);
}
void bootstrap();
