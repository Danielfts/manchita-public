import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { ModePingDto } from './dto/mode-ping.dto';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from 'src/user/entities/user.entity';

@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Post('mode-ping')
  modePing(
    @Body() dto: ModePingDto,
    @RequestUserId() userId: string,
  ): Promise<void> {
    return this.activityService.recordPing(userId, dto.mode);
  }

  @Get('mode-summary')
  getOwnModeSummary(@RequestUserId() userId: string) {
    return this.activityService.getModeSummary(userId);
  }

  @Get('mode-summary/user')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  getUserModeSummary(@Query('userId') targetUserId: string) {
    return this.activityService.getModeSummary(targetUserId);
  }
}
