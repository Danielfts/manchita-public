import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Sse,
  Query,
  MessageEvent,
  Res,
  ParseUUIDPipe,
  Put,
  ValidationPipe,
} from '@nestjs/common';
import { ChatsService } from './chats.service';
import { CreateChatDto } from './dto/create-chat.dto';
import { Chat } from './entities/chat.entity';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { PromptDto } from './dto/prompt.dto';
import { concat, map, Observable, of } from 'rxjs';
import { SkipJwt } from 'src/auth/decorators/public.decorator';
import { LlmService } from 'src/llm/llm.service';
import { Response } from 'express';
import { ReactionDto } from './dto/reaction.dto';
import { CommentDto } from './dto/comment.dto';
import { RenameChatDto } from './dto/rename-chat.dto';
import { FindConversationsQueryDto } from './dto/find-conversations-query.dto';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from 'src/user/entities/user.entity';

@Controller('chats')
export class ChatsController {
  constructor(
    private readonly chatsService: ChatsService,
    private readonly llmService: LlmService,
  ) {}

  @Sse(':id/prompt')
  async promptLlm(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PromptDto,
  ): Promise<Observable<MessageEvent>> {
    const stream = (
      await this.chatsService.promptQnA(id, query.prompt, query.isDummy)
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

  /**
   * Cross-user QnA conversation browser for ROOT and ADMIN. Declared before
   * `:id`, whose UUID pipe would otherwise reject the static segment. Which
   * conversations are visible is decided in the service from the database role.
   */
  @Get('conversations')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findConversations(
    @Query() query: FindConversationsQueryDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.chatsService.findConversationsForActor(query, doneBy);
  }

  @Get('conversations/:chatId')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findConversation(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.chatsService.findConversationForActor(chatId, doneBy);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatsService.findOne(id);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.chatsService.remove(id, doneBy);
  }

  @Post(':chatId/messages/:messageId/reaction')
  setMessageReaction(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('messageId') messageId: string,
    @Body() reactionDto: ReactionDto,
    @RequestUserId() userId: string,
  ) {
    return this.chatsService.setMessageReaction(
      chatId,
      messageId,
      reactionDto.reaction,
      userId,
    );
  }

  @Post(':chatId/messages/:messageId/comment')
  setMessageComment(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('messageId') messageId: string,
    @Body() commentDto: CommentDto,
    @RequestUserId() userId: string,
  ) {
    return this.chatsService.setMessageCommment(
      chatId,
      messageId,
      commentDto.comment,
      userId,
    );
  }

  @Put(':chatId/name')
  rename(
    @Param('chatId', ParseUUIDPipe) id: string,
    @Body() body: RenameChatDto,
  ) {
    const { name } = body;
    return this.chatsService.updateChat(id, { name });
  }
}
