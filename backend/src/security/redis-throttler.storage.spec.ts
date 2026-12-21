import { Logger } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Queue } from 'bullmq';
import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  it('continues enforcing limits locally and logs one warning when Redis fails', async () => {
    const warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const redis = {
      defineCommand: jest.fn(),
      runCommand: jest.fn().mockImplementation(() => {
        throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' });
      }),
    };
    const queue = { client: Promise.resolve(redis) } as unknown as Queue;
    const storage = new RedisThrottlerStorage(queue);

    const first = await storage.increment('client', 60_000, 1, 30_000, 'default');
    const second = await storage.increment('client', 60_000, 1, 30_000, 'default');

    expect(first).toMatchObject({ totalHits: 1, isBlocked: false });
    expect(second).toMatchObject({ totalHits: 2, isBlocked: true });
    expect(warning).toHaveBeenCalledTimes(1);
    warning.mockRestore();
  });
});
