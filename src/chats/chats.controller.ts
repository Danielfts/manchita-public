import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Sse,
  Query,
  MessageEvent,
  Headers,
  Header,
  Res,
} from '@nestjs/common';
import { ChatsService } from './chats.service';
import { CreateChatDto } from './dto/create-chat.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { Chat } from './entities/chat.entity';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { PromptDto } from './dto/prompt.dto';
import { concat, map, Observable, of } from 'rxjs';
import { SkipJwt } from 'src/auth/decorators/public.decorator';
import { LlmService } from 'src/llm/llm.service';
import { Response } from 'express';

@Controller('chats')
export class ChatsController {
  constructor(
    private readonly chatsService: ChatsService,
    private readonly llmService: LlmService,
  ) {}

  @Sse(':id/prompt')
  async promptLlm(
    @Param('id') id: string,
    @Query() query: PromptDto,
  ): Promise<Observable<MessageEvent>> {
    const stream = (
      await this.chatsService.prompt(id, query.prompt, query.isDummy)
    ).pipe(
      map(
        (data) =>
          ({
            data,
          }) as MessageEvent,
      ),
    );
    return concat(stream, of({ data: 'END' }));
  }

  @Post('load-documents')
  async loadDocuments() {
    await this.llmService.loadDocuments();
    return 'Documents loaded successfully';
  }

  @Get('graph')
  @SkipJwt()
  async getLlmGraph(@Res() res: Response) {
    const mermaidCode = await this.llmService.getGraphImage();
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', 'attachment; filename="graph.mmd"');
    res.send(mermaidCode);
  }

  @Post()
  create(@Body() dto: CreateChatDto, @RequestUserId() doneBy: string) {
    return this.chatsService.create(dto, doneBy);
  }

  @Get()
  async findAll(@RequestUserId() doneBy: string): Promise<Chat[]> {
    return this.chatsService.findAll(doneBy);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.chatsService.findOne(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @RequestUserId() doneBy: string) {
    return this.chatsService.remove(id, doneBy);
  }
}
