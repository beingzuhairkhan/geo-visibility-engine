import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { warnRedisUnavailable } from '../security/redis-resilience';

@Injectable()
export class AnalysisScheduler {
  private readonly logger = new Logger(AnalysisScheduler.name);
  constructor(
    @InjectModel(CollectedSignal.name) private readonly signals: Model<CollectedSignalDocument>,
    @InjectQueue('analysis-queue') private readonly queue: Queue,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean, workspaceId = DEFAULT_WORKSPACE_ID) {
    const name = `scheduled-analysis-${workspaceId}`;
    if (this.scheduler.doesExist('cron', name)) this.scheduler.deleteCronJob(name);
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void WorkspaceContext.runWorkspace(workspaceId, () => this.enqueuePending()).catch((error) => this.logger.error(`Scheduled analysis failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob(name, job);
    job.start();
  }

  async enqueuePending() {
    const signals = await this.signals.find({
      processingStatus: { $in: [ProcessingStatus.PENDING, ProcessingStatus.RETRYING] },
    }).select('_id').sort({ createdAt: 1 }).limit(500).lean();
    let queued = 0;
    let skipped = 0;
    for (const signal of signals) {
      const workspaceId = WorkspaceContext.currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
      try {
        const job = await this.queue.add('analyze-signal', { signalId: String(signal._id), workspaceId }, {
          jobId: `signal-${workspaceId}-${signal._id}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: { age: 86400, count: 5000 },
          removeOnFail: false,
        });
        if (job.id) queued++;
      } catch (error) {
        skipped = signals.length - queued;
        warnRedisUnavailable(this.logger, 'pending signal analysis jobs were not queued', error);
        break;
      }
    }
    return { queued, skipped, status: skipped ? (queued ? 'partial' : 'unavailable') : 'completed' };
  }
}
