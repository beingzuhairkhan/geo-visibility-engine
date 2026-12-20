import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { CronJob } from 'cron';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class CollectionScheduler implements OnModuleInit {
  private readonly logger = new Logger(CollectionScheduler.name);
  constructor(@InjectQueue('collection-queue') private queue: Queue, private config: ConfigService, private scheduler: SchedulerRegistry) {}
  onModuleInit() {
    this.configureSchedule(this.config.get<string>('COLLECTION_CRON') ?? '0 0 3 * * *', this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata', true, DEFAULT_WORKSPACE_ID);
  }
  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean, workspaceId = DEFAULT_WORKSPACE_ID) {
    const name = `daily-public-collection-${workspaceId}`;
    if (this.scheduler.doesExist('cron', name)) this.scheduler.deleteCronJob(name);
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void WorkspaceContext.runWorkspace(workspaceId, () => this.collectDaily()).catch((error) => this.logger.error(`Scheduled collection failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob(name, job);
    job.start();
  }
  async collectDaily() {
    const queryList = (this.config.get<string>('COLLECTION_QUERIES') ?? 'hair fall India\nhair growth serum India\nrosemary oil hair India').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30);
    const timeZone = this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata';
    const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const workspaceId = WorkspaceContext.currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    const key = createHash('sha256').update(`scheduled-collection:${workspaceId}:${day}`).digest('hex').slice(0, 40);
    try {
      const jobId = `${workspaceId}-${key}`;
      const job = await this.queue.add('collect', { runId: key, queries: queryList, sources: ['serper'], workspaceId }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
      this.logger.log(`Scheduled collection queued for ${day}: ${job.id}`);
      return { runId: key, jobId: job.id, status: await job.getState() };
    } catch (error) {
      this.logger.error(`Scheduled collection enqueue failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    }
  }
}
