import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Queue } from 'bullmq';

const INCREMENT_SCRIPT = `
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then
  return { tonumber(ARGV[2]) + 1, redis.call('PTTL', KEYS[1]), 1, blocked }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local expires = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, expires, 1, tonumber(ARGV[3]) }
end
return { hits, expires, 0, 0 }
`;

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly registeredClients = new WeakSet<object>();
  constructor(@InjectQueue('throttler-storage') private readonly queue: Queue) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string): Promise<{ totalHits: number; timeToExpire: number; isBlocked: boolean; timeToBlockExpire: number }> {
    const redis = await this.queue.client;
    if (!this.registeredClients.has(redis)) {
      redis.defineCommand('geoRateLimit', { numberOfKeys: 2, lua: INCREMENT_SCRIPT });
      this.registeredClients.add(redis);
    }
    const baseKey = `geo:throttle:${throttlerName}:${key}`;
    const result = await redis.runCommand('geoRateLimit', [`${baseKey}:window`, `${baseKey}:block`, ttl, limit, blockDuration]);
    if (!Array.isArray(result) || result.length < 4) throw new Error('Redis rate-limit script returned an invalid response');
    return {
      totalHits: Number(result[0]),
      timeToExpire: Math.max(0, Number(result[1])),
      isBlocked: Number(result[2]) === 1,
      timeToBlockExpire: Math.max(0, Number(result[3])),
    };
  }
}
