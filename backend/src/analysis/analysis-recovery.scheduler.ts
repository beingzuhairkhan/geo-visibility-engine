import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { Model } from 'mongoose';
import { CronJob } from 'cron';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class AnalysisRecoveryScheduler implements OnModuleInit {
  private readonly logger = new Logger(AnalysisRecoveryScheduler.name);
  private recovering = false;
  constructor(
    @InjectModel(CollectedSignal.name) private readonly signals: Model<CollectedSignalDocument>,
    @InjectQueue('analysis-queue') private readonly queue: Queue,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit() {
    const job = CronJob.from({ cronTime: '*/1 * * * *', onTick: () => void this.recover() });
    this.scheduler.addCronJob('analysis-lease-recovery', job);
    job.start();
    void this.recover();
  }

  async recover(): Promise<{ recovered: number }> {
    if (this.recovering) return { recovered: 0 };
    this.recovering = true;
    let recovered = 0;
    try {
      const expired = await this.signals.collection.find({ processingStatus: ProcessingStatus.PROCESSING, leaseExpiresAt: { $lte: new Date() } }, { projection: { _id: 1, workspaceId: 1 } }).limit(250).toArray();
      for (const signal of expired) {
        const workspaceId = String(signal.workspaceId ?? DEFAULT_WORKSPACE_ID);
        await WorkspaceContext.runWorkspace(workspaceId, async () => {
        const id = String(signal._id);
        const claimed = await this.signals.updateOne({ _id: signal._id, processingStatus: ProcessingStatus.PROCESSING, leaseExpiresAt: { $lte: new Date() } }, { $set: { processingStatus: ProcessingStatus.RETRYING }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
        if (!claimed.modifiedCount) return;
        const jobId = `signal-${workspaceId}-${id}`;
        const existing = await this.queue.getJob(jobId) ?? (workspaceId === DEFAULT_WORKSPACE_ID ? await this.queue.getJob(`signal-${id}`) : undefined);
        if (existing) {
          const state = await existing.getState();
          if (state === 'failed') { await existing.retry('failed'); recovered++; }
          else if (state === 'completed') { await this.queue.add('analyze-signal', { signalId: id, workspaceId }, { jobId: `${jobId}-recovery-${Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 } }); recovered++; }
        } else {
          await this.queue.add('analyze-signal', { signalId: id, workspaceId }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: false });
          recovered++;
        }
        });
      }
      if (recovered) this.logger.log(`Recovered ${recovered} expired analysis leases`);
      return { recovered };
    } catch (error) {
      this.logger.error(`Analysis lease recovery failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return { recovered };
    } finally {
      this.recovering = false;
    }
  }
}
