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
    const database = this.database.readyState === 1 ? 'connected' : 'disconnected';
    let redis = 'connected';
    try { const client = await this.queue.client as unknown as { ping(): Promise<string> }; await client.ping(); } catch { redis = 'disconnected'; }
    return { status: database === 'connected' && redis === 'connected' ? 'ok' : 'degraded', database, redis };
  }

  @Get('ready') async ready() { return this.health(); }
}
