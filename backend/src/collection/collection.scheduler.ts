import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { CronJob } from 'cron';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { warnRedisUnavailable } from '../security/redis-resilience';

@Injectable()
export class CollectionScheduler implements OnModuleInit {
  private readonly logger = new Logger(CollectionScheduler.name);
  constructor(@InjectQueue('collection-queue') private queue: Queue, private config: ConfigService, private scheduler: SchedulerRegistry) {}
  onModuleInit() {
    this.configureSchedule(this.config.get<string>('COLLECTION_CRON') ?? '0 2 * * 1', this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata', true, DEFAULT_WORKSPACE_ID);
  }
  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean, workspaceId = DEFAULT_WORKSPACE_ID) {
    const name = `scheduled-public-collection-${workspaceId}`;
    if (this.scheduler.doesExist('cron', name)) this.scheduler.deleteCronJob(name);
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void WorkspaceContext.runWorkspace(workspaceId, () => this.collectDaily()).catch((error) => this.logger.error(`Scheduled collection failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob(name, job);
    job.start();
  }
  async collectDaily() {
    const queryList = (this.config.get<string>('COLLECTION_QUERIES') ?? [
      'site:reddit.com hair fall India question',
      'site:reddit.com hair loss India question',
      'site:reddit.com hair shedding India question',
      'site:reddit.com hair thinning India question',
      'site:reddit.com hair growth serum India question',
      'site:reddit.com rosemary oil hair growth question',
      'site:reddit.com shampoo hair fall India question',
      'site:reddit.com scalp care hair loss question',
      'site:reddit.com dandruff hair fall question',
      'site:reddit.com hair breakage India question',
      'site:quora.com hair fall India question',
      'site:quora.com hair loss India question',
      'site:quora.com hair shedding India question',
      'site:quora.com hair thinning India question',
      'site:quora.com hair growth serum India question',
      'site:quora.com rosemary oil hair growth question',
      'site:quora.com shampoo hair fall India question',
      'site:quora.com scalp care hair loss question',
      'site:quora.com dandruff hair fall question',
      'site:quora.com hair breakage India question',
    ].join('\n')).split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30);
    const workspaceId = WorkspaceContext.currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    const scheduleSlot = new Date().toISOString().slice(0, 16);
    const key = createHash('sha256').update(`scheduled-collection:${workspaceId}:${scheduleSlot}`).digest('hex').slice(0, 40);
    try {
      const jobId = `${workspaceId}-${key}`;
      const sources = ['serper', 'serpapi'];
      try {
        const job = await this.queue.add('collect', { runId: key, queries: queryList, sources, workspaceId }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
        this.logger.log(`Scheduled collection queued for ${scheduleSlot}: ${job.id}`);
        return { runId: key, jobId: job.id, status: await job.getState(), sources };
      } catch (error) {
        warnRedisUnavailable(this.logger, 'scheduled collection was skipped', error);
        return { runId: key, jobId: null, status: 'unavailable', sources };
      }
    } catch (error) {
      this.logger.error(`Scheduled collection enqueue failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    }
  }
}
