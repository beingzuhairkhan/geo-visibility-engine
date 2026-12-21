import type { Logger } from '@nestjs/common';

let warningLogged = false;

export function warnRedisUnavailable(logger: Pick<Logger, 'warn'>, operation: string, error?: unknown) {
  if (warningLogged) return;
  warningLogged = true;
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? `, code ${error.code}`
    : '';
  const errorType = error instanceof Error ? ` (${error.name}${code})` : '';
  logger.warn(`Redis unavailable${errorType}; ${operation} is degraded`);
}
