import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { WorkspaceContext } from './workspace-scope';

@Injectable()
export class WorkspaceContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ user?: { sub?: string; role?: string; workspaceId?: string } }>();
    if (!request.user) return next.handle();
    const principal = {
      workspaceId: request.user.workspaceId,
      role: request.user.role,
      isPlatformAdmin: request.user.role === 'SUPER_ADMIN',
    };
    return new Observable((subscriber) => WorkspaceContext.run(principal, () => next.handle().subscribe(subscriber)));
  }
}
