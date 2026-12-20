import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { Model } from 'mongoose';
import { CronJob } from 'cron';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';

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

  async recover() {
    if (this.recovering) return;
    this.recovering = true;
    try {
      const expired = await this.signals.find({ processingStatus: ProcessingStatus.PROCESSING, leaseExpiresAt: { $lte: new Date() } }).select('_id').limit(250).lean();
      for (const signal of expired) {
        const id = String(signal._id);
        const claimed = await this.signals.updateOne({ _id: signal._id, processingStatus: ProcessingStatus.PROCESSING, leaseExpiresAt: { $lte: new Date() } }, { $set: { processingStatus: ProcessingStatus.RETRYING }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
        if (!claimed.modifiedCount) continue;
        const jobId = `signal-${id}`;
        const existing = await this.queue.getJob(jobId);
        if (existing) {
          const state = await existing.getState();
          if (state === 'failed') await existing.retry('failed');
          else if (state === 'completed') await this.queue.add('analyze-signal', { signalId: id }, { jobId: `${jobId}-recovery-${Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 } });
        } else {
          await this.queue.add('analyze-signal', { signalId: id }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: false });
        }
      }
      if (expired.length) this.logger.log(`Recovered ${expired.length} expired analysis leases`);
    } catch (error) {
      this.logger.error(`Analysis lease recovery failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      this.recovering = false;
    }
  }
}
