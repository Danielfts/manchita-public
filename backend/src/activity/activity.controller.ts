import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { ViewPingDto } from './dto/view-ping.dto';
import { ActivityScopeQueryDto } from './dto/activity-scope-query.dto';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from 'src/user/entities/user.entity';

@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Post('view-ping')
  ping(
    @Body() dto: ViewPingDto,
    @RequestUserId() userId: string,
  ): Promise<void> {
    return this.activityService.recordPing(userId, dto.view);
  }

  @Get('summary')
  getOwnSummary(@RequestUserId() userId: string) {
    return this.activityService.getSummary(userId);
  }

  /**
   * Someone else's summary. The `@Roles` guard keeps plain users out; whose
   * numbers an actor may actually read is decided in the service from the role
   * stored in the database, so a demotion takes effect immediately.
   */
  @Get('summary/user')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  getUserSummary(
    @Query() query: ActivityScopeQueryDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.activityService.getSummaryForActor(query.userId, doneBy);
  }
}
