import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { Model } from 'mongoose';
import { CronJob } from 'cron';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { signalRejectionReason } from '../questions/question-quality';
import { warnRedisUnavailable } from '../security/redis-resilience';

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
      const now = new Date();
      const pendingRecovery = await this.signals.collection.find({
        $or: [
          { processingStatus: ProcessingStatus.FAILED },
          { processingStatus: ProcessingStatus.PROCESSING, $or: [{ leaseExpiresAt: { $lte: now } }, { leaseExpiresAt: { $exists: false } }] },
        ],
      }, { projection: { _id: 1, workspaceId: 1, processingStatus: 1, leaseExpiresAt: 1, title: 1, snippet: 1, keyword: 1, sourceUrl: 1, canonicalUrl: 1 } }).limit(250).toArray();
      for (const signal of pendingRecovery) {
        let queueUnavailable = false;
        const workspaceId = String(signal.workspaceId ?? DEFAULT_WORKSPACE_ID);
        await WorkspaceContext.runWorkspace(workspaceId, async () => {
        const id = String(signal._id);
        const reason = signalRejectionReason(`${signal.title ?? ''} ${signal.snippet ?? ''} ${signal.keyword ?? ''}`, signal.sourceUrl ?? signal.canonicalUrl);
        const statusFilter = signal.processingStatus === ProcessingStatus.FAILED
          ? { processingStatus: ProcessingStatus.FAILED }
          : { processingStatus: ProcessingStatus.PROCESSING, $or: [{ leaseExpiresAt: { $lte: now } }, { leaseExpiresAt: { $exists: false } }] };
        if (reason) {
          await this.signals.updateOne({ _id: signal._id, ...statusFilter }, { $set: { processingStatus: ProcessingStatus.SKIPPED, rejectionReason: reason, rejectedAt: now }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
          return;
        }
        const claimed = await this.signals.updateOne({ _id: signal._id, ...statusFilter }, { $set: { processingStatus: ProcessingStatus.RETRYING }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
        if (!claimed.modifiedCount) return;
        const jobId = `signal-${workspaceId}-${id}-recovery-${Date.now()}`;
        try {
          await this.queue.add('analyze-signal', { signalId: id, workspaceId }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: false });
          recovered++;
        } catch (error) {
          await this.signals.updateOne({ _id: signal._id, processingStatus: ProcessingStatus.RETRYING }, { $set: { processingStatus: ProcessingStatus.FAILED } });
          warnRedisUnavailable(this.logger, 'analysis lease recovery is paused', error);
          queueUnavailable = true;
        }
        });
        if (queueUnavailable) break;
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

  async retryFailed(limit = 500): Promise<{ selected: number; queued: number; skipped: number; errors: string[] }> {
    const failed = await this.signals.find({ processingStatus: ProcessingStatus.FAILED })
      .select('_id workspaceId title snippet keyword sourceUrl canonicalUrl')
      .sort({ updatedAt: 1 })
      .limit(Math.min(Math.max(Math.floor(limit) || 500, 1), 500))
      .lean();
    let queued = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const signal of failed) {
      const workspaceId = String(signal.workspaceId ?? DEFAULT_WORKSPACE_ID);
      let queueUnavailable = false;
      try {
        await WorkspaceContext.runWorkspace(workspaceId, async () => {
          const reason = signalRejectionReason(`${signal.title ?? ''} ${signal.snippet ?? ''} ${signal.keyword ?? ''}`, signal.sourceUrl ?? signal.canonicalUrl);
          if (reason) {
            const rejected = await this.signals.updateOne(
              { _id: signal._id, processingStatus: ProcessingStatus.FAILED },
              { $set: { processingStatus: ProcessingStatus.SKIPPED, rejectionReason: reason, rejectedAt: new Date() }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } },
            );
            if (rejected.modifiedCount) skipped++;
            return;
          }
          const claimed = await this.signals.updateOne(
            { _id: signal._id, processingStatus: ProcessingStatus.FAILED },
            { $set: { processingStatus: ProcessingStatus.RETRYING } },
          );
          if (!claimed.modifiedCount) {
            skipped++;
            return;
          }

          try {
            const retryId = `signal-${workspaceId}-${String(signal._id)}-manual-retry-${Date.now()}-${queued}`;
            await this.queue.add('analyze-signal', { signalId: String(signal._id), workspaceId }, {
              jobId: retryId,
              attempts: 3,
              backoff: { type: 'exponential', delay: 2000 },
              removeOnComplete: { age: 86400, count: 5000 },
              removeOnFail: false,
            });
            queued++;
          } catch (error) {
            await this.signals.updateOne(
              { _id: signal._id, processingStatus: ProcessingStatus.RETRYING },
              { $set: { processingStatus: ProcessingStatus.FAILED } },
            );
            warnRedisUnavailable(this.logger, 'failed-signal retries are paused', error);
            queueUnavailable = true;
            skipped++;
          }
        });
        if (queueUnavailable) break;
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        errors.push(`${String(signal._id)}: ${detail}`);
        this.logger.error(`Failed to enqueue signal retry ${String(signal._id)}: ${detail}`);
      }
    }

    return { selected: failed.length, queued, skipped, errors };
  }
}
