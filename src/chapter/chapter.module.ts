import { Module } from '@nestjs/common';
import { ChapterService } from './chapter.service';
import { ChapterController } from './chapter.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Chapter } from './entities/chapter.entity';
import { LlmModule } from 'src/llm/llm.module';
import { LlmService } from 'src/llm/llm.service';

@Module({
  imports: [TypeOrmModule.forFeature([Chapter]), LlmModule],
  controllers: [ChapterController],
  providers: [ChapterService, LlmService],
})
export class ChapterModule {}
