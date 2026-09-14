import {
  Controller,
  Get,
  Logger,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { UserRole } from 'src/user/entities/user.entity';
import { ReportScopeQueryDto } from './dto/report-scope-query.dto';
import { contentDisposition } from './report-format';
import { PreparedReport, ReportsService } from './reports.service';

const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Excel downloads of journals and AI conversations.
 *
 * The `@Roles` guard keeps out plain users; whose content lands in a file is
 * decided in the service from the role stored in the database. Bulk routes
 * cover one user with `?userId=`, or everyone the actor supervises without it.
 */
@Controller('reports')
@Roles(UserRole.ROOT, UserRole.ADMIN)
export class ReportsController {
  private readonly logger = new Logger(ReportsController.name);

  constructor(private readonly reportsService: ReportsService) {}

  @Get('journals')
  async downloadJournals(
    @Query() query: ReportScopeQueryDto,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareJournalsReport(doneBy, query.userId),
    );
  }

  @Get('journals/:gameId')
  async downloadJournal(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareJournalReport(gameId, doneBy),
    );
  }

  @Get('conversations')
  async downloadConversations(
    @Query() query: ReportScopeQueryDto,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareConversationsReport(
        doneBy,
        query.userId,
      ),
    );
  }

  @Get('conversations/chats/:chatId')
  async downloadChat(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareChatReport(chatId, doneBy),
    );
  }

  @Get('conversations/games/:gameId')
  async downloadGame(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareGameReport(gameId, doneBy),
    );
  }

  @Get('conversations/games/:gameId/chats/:chatId')
  async downloadGameChat(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
    @Res() res: Response,
  ) {
    await this.send(
      res,
      await this.reportsService.prepareGameChatReport(gameId, chatId, doneBy),
    );
  }

  /**
   * Streams a prepared report. Headers are only set once preparation has
   * succeeded, so authorisation failures and 404s still reach the client as
   * regular error responses. A failure mid-stream can no longer change the
   * status, so the connection is dropped and the client sees a failed download.
   */
  private async send(res: Response, report: PreparedReport) {
    res.setHeader('Content-Type', XLSX_MIME_TYPE);
    res.setHeader('Content-Disposition', contentDisposition(report.filename));
    res.setHeader('Cache-Control', 'no-store');
    try {
      await report.write(res);
    } catch (error) {
      this.logger.error(`Failed to stream ${report.filename}`, error);
      res.destroy(error instanceof Error ? error : undefined);
    }
  }
}
