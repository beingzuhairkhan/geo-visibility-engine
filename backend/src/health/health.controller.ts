import { Controller, Get, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../auth/auth.schemas';
import { CollectedSignal, CollectedSignalDocument } from '../collection/collected-signal.schema';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    @InjectConnection() private readonly database: Connection,
    @InjectQueue('health-check') private readonly queue: Queue,
    @InjectQueue('collection-queue') private readonly collectionQueue: Queue,
    @InjectQueue('analysis-queue') private readonly analysisQueue: Queue,
    @InjectQueue('question-grouping-queue') private readonly groupingQueue: Queue,
    @InjectQueue('visibility-queue') private readonly visibilityQueue: Queue,
    @InjectModel(CollectedSignal.name) private readonly signals: Model<CollectedSignalDocument>,
  ) {}

  @Get('live') live() { return { status: 'up', service: 'api', time: new Date().toISOString() }; }

  @Get()
  async health() {
    let database = 'disconnected';
    try { if (this.database.readyState === 1 && this.database.db) { await this.database.db.admin().ping(); database = 'connected'; } } catch { database = 'disconnected'; }
    let redis: 'connected' | 'degraded' | 'disconnected' = 'disconnected';
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const probe = (async () => {
        const client = await this.queue.client as unknown as { status: string; ping(): Promise<string> };
        if (client.status !== 'ready') return ['connecting', 'connect', 'reconnecting', 'wait'].includes(client.status) ? 'degraded' as const : 'disconnected' as const;
        await client.ping();
        return 'connected' as const;
      })();
      redis = await Promise.race([probe, new Promise<'degraded'>((resolve) => { timeout = setTimeout(() => resolve('degraded'), 1000); })]);
    } catch { redis = 'disconnected'; }
    finally { if (timeout) clearTimeout(timeout); }
    return { status: 'up', database, redis };
  }

  @Get('ready') async ready() { return this.health(); }

  @Get('metrics') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN)
  async metrics() {
    const queues = await Promise.all([
      this.collectionQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
      this.analysisQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
      this.groupingQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
      this.visibilityQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
    ]);
    const signals = await this.signals.aggregate([{ $group: { _id: '$processingStatus', count: { $sum: 1 } } }]);
    return {
      sampledAt: new Date().toISOString(),
      stages: Object.fromEntries(['collection', 'analysis', 'question-grouping', 'visibility'].map((name, index) => [name, queues[index]])),
      signalStatuses: Object.fromEntries(signals.map((entry) => [entry._id, entry.count])),
    };
  }
}
