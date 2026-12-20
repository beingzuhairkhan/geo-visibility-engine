import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';

@Injectable()
export class AnalysisScheduler {
  private readonly logger = new Logger(AnalysisScheduler.name);
  constructor(
    @InjectModel(CollectedSignal.name) private readonly signals: Model<CollectedSignalDocument>,
    @InjectQueue('analysis-queue') private readonly queue: Queue,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean) {
    if (this.scheduler.doesExist('cron', 'scheduled-analysis')) this.scheduler.deleteCronJob('scheduled-analysis');
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void this.enqueuePending().catch((error) => this.logger.error(`Scheduled analysis failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob('scheduled-analysis', job);
    job.start();
  }

  async enqueuePending() {
    const signals = await this.signals.find({
      processingStatus: { $in: [ProcessingStatus.PENDING, ProcessingStatus.RETRYING] },
    }).select('_id').sort({ createdAt: 1 }).limit(500).lean();
    let queued = 0;
    for (const signal of signals) {
      const job = await this.queue.add('analyze-signal', { signalId: String(signal._id) }, {
        jobId: `signal-${signal._id}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { age: 86400, count: 5000 },
        removeOnFail: false,
      });
      if (job.id) queued++;
    }
    return { queued };
  }
}
