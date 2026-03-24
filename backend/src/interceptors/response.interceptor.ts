import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface Response<T> {
  message: string;
  data: T;
}

@Injectable()
export class TransformResponseInterceptor<T> implements NestInterceptor<
  T,
  Response<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<Response<T>> {
    // Get the request object to potentially extract information for custom messages
    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method;
    const url = request.url;

    return next.handle().pipe(
      map((data: T) => {
        // Generate appropriate message based on the request
        let message = 'Operation successful';

        if (method === 'GET') {
          message =
            url.includes('/') && url.split('/').length > 2
              ? 'Resource retrieved successfully'
              : 'Resources retrieved successfully';
        } else if (method === 'POST') {
          message = 'Resource created successfully';
        } else if (method === 'PATCH' || method === 'PUT') {
          message = 'Resource updated successfully';
        } else if (method === 'DELETE') {
          message = 'Resource deleted successfully';
        }

        return {
          message,
          data,
        };
      }),
    );
  }
}
