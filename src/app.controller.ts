import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AppService } from './app.service';
import { LocalAuthGuard } from './auth/guards/local-auth/local-auth.guard';
import { SkipJwt } from './auth/decorators/public.decorator';
import { AuthService } from './auth/auth.service';
import RequestWithUser from './auth/interfaces/request-with-user';
import { RequestUserId } from './shared/decorators/request-user-id.decorator';
import { UserService } from './user/user.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly authService: AuthService,
    private readonly userService: UserService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @UseGuards(LocalAuthGuard)
  @SkipJwt()
  @Post('auth/login')
  login(@Req() req: RequestWithUser) {
    const result = this.authService.login(req);
    return result;
  }

  @Get('profile')
  getProfile(@RequestUserId() userId: string) {
    const result = this.userService.findOne(userId);
    return result;
  }
}
