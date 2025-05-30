import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import configuration, {
  schema as configSchema,
  IConfiguration,
} from './config/configuration';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatsModule } from './chats/chats.module';
import { SnakeNamingStrategy } from './config/database';
import { Chat } from './chats/entities/chat.entity';
import { UserModule } from './user/user.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
      validationSchema: configSchema,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService<IConfiguration>) => {
        const nodeEnv = configService.get('nodeEnv', { infer: true });
        const dbConfig = configService.get('database', { infer: true });
        return {
          type: dbConfig?.type,
          host: dbConfig?.host,
          port: dbConfig?.port,
          username: dbConfig?.username,
          password: dbConfig?.password,
          database: dbConfig?.database,
          namingStrategy: new SnakeNamingStrategy(),
          entities: [Chat],
          synchronize: nodeEnv === 'development',
        };
      },
    }),
    ChatsModule,
    UserModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
