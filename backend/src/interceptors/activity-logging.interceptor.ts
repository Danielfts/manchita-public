import {
  CallHandler,
  ExecutionContext,
  Inject,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { SessionService } from 'src/session/session.service';
import RequestUserData from 'src/auth/interfaces/request-user-data';
import { Reflector } from '@nestjs/core';
import { SKIP_JWT_KEY } from 'src/auth/decorators/public.decorator';

export class ActivityLoggingInterceptor implements NestInterceptor {
  constructor(
    @Inject() private sessionService: SessionService,
    private readonly reflector: Reflector,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<any>,
  ): Observable<any> | Promise<Observable<any>> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(SKIP_JWT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!isPublic) {
      const request = context
        .switchToHttp()
        .getRequest<{ user: RequestUserData }>();
      const userId = request.user.id;
      this.sessionService.updateUserActivity(userId);
    }
    return next.handle();
  }
}
