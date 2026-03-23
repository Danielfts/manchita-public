import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Res,
} from '@nestjs/common';
import { ChapterService } from './chapter.service';
import { LlmService } from 'src/llm/llm.service';
import { SkipJwt } from 'src/auth/decorators/public.decorator';
import { Response } from 'express';

@Controller('chapters')
export class ChapterController {
  constructor(
    private readonly chapterService: ChapterService,
    private readonly llmService: LlmService,
  ) {}

  @Get()
  findAll() {
    return this.chapterService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.chapterService.findOne(id);
  }

  @Get(':id/graph')
  @SkipJwt()
  async getChapterGraph(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const mermaidCode = await this.llmService.getChapterGraphImage(id);
    if (!mermaidCode) {
      throw new NotFoundException(`Graph not found for chapter ${id}`);
    }
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="chapter-${id}-graph.mmd"`,
    );
    res.send(mermaidCode);
  }
}
