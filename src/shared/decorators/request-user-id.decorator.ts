import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import RequestUserData from 'src/auth/interfaces/request-user-data';

/**
 * Decorator to extract the user UUID from the request
 */
export const RequestUserId = createParamDecorator<string>(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user: RequestUserData }>();
    return request.user.id;
  },
);
