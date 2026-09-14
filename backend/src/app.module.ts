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
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { AuthService } from './auth/auth.service';
import { UserService } from './user/user.service';
import { JwtService } from '@nestjs/jwt';
import { User } from './user/entities/user.entity';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtAuthGuard } from './auth/guards/jwt-auth/jwt-auth.guard';
import { LlmModule } from './llm/llm.module';
import { MedalModule } from './medal/medal.module';
import { ServeStaticModule } from '@nestjs/serve-static';
import { SessionModule } from './session/session.module';
import { TransformResponseInterceptor } from './interceptors/response.interceptor';
import { ActivityLoggingInterceptor } from './interceptors/activity-logging.interceptor';
import { SessionService } from './session/session.service';
import { Session as SessionEntity } from './session/entities/session.entity';
import { ChapterModule } from './chapter/chapter.module';
import { GameModule } from './game/game.module';
import { RolesGuard } from './auth/guards/roles/roles.guard';
import { UsersMedals } from './medal/entities/users-medals.entity';
import { ActivityModule } from './activity/activity.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
      validationSchema: configSchema,
    }),
    ServeStaticModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configServcie: ConfigService<IConfiguration>) => {
        return [{ rootPath: configServcie.get('webAppPath') }];
      },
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
          autoLoadEntities: true,
          synchronize: nodeEnv === 'development',
        };
      },
    }),
    TypeOrmModule.forFeature([User, SessionEntity, UsersMedals]),
    ChatsModule,
    UserModule,
    AuthModule,
    LlmModule,
    MedalModule,
    SessionModule,
    ChapterModule,
    GameModule,
    ActivityModule,
    ReportsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    AuthService,
    UserService,
    JwtService,
    SessionService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TransformResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ActivityLoggingInterceptor },
  ],
})
export class AppModule {}
