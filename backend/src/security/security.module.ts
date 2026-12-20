import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { RedisThrottlerStorage } from './redis-throttler.storage';

@Module({
  imports: [BullModule.registerQueue({ name: 'throttler-storage' })],
  providers: [RedisThrottlerStorage],
  exports: [RedisThrottlerStorage],
})
export class SecurityModule {}
