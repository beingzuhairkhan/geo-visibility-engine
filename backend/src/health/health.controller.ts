import { Controller, Get, Inject } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';

@Controller('health')
export class HealthController {
  constructor(
    @InjectConnection() private readonly database: Connection,
    @InjectQueue('health-check') private readonly queue: Queue,
  ) {}

  @Get('live') live() { return { status: 'ok', service: 'api', time: new Date().toISOString() }; }

  @Get()
  async health() {
    let database = 'disconnected';
    try { if (this.database.readyState === 1 && this.database.db) { await this.database.db.admin().ping(); database = 'connected'; } } catch { database = 'disconnected'; }
    let redis = 'connected';
    try { const client = await this.queue.client as unknown as { ping(): Promise<string> }; await client.ping(); } catch { redis = 'disconnected'; }
    return { status: database === 'connected' && redis === 'connected' ? 'ok' : 'degraded', database, redis };
  }

  @Get('ready') async ready() { return this.health(); }
}
