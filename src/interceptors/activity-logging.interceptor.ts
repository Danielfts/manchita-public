import {
  CallHandler,
  ExecutionContext,
  Inject,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { SessionService } from 'src/session/session.service';
import RequestUserData from 'src/auth/interfaces/request-user-data';

export class ActivityLoggingInterceptor implements NestInterceptor {
  constructor(@Inject() private sessionService: SessionService) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<any>,
  ): Observable<any> | Promise<Observable<any>> {
    const request = context
      .switchToHttp()
      .getRequest<{ user: RequestUserData }>();
    const userId = request.user.id;
    this.sessionService.updateUserActivity(userId);
    return next.handle();
  }
}
