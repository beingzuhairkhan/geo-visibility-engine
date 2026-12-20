import { Injectable, Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { VisibilityService } from './visibility.service';

@Injectable()
export class VisibilityScheduler {
  private readonly logger = new Logger(VisibilityScheduler.name);
  constructor(private readonly scheduler: SchedulerRegistry, private readonly visibility: VisibilityService) {}

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean) {
    if (this.scheduler.doesExist('cron', 'scheduled-visibility')) this.scheduler.deleteCronJob('scheduled-visibility');
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void this.enqueueScheduled().catch((error) => this.logger.error(`Scheduled visibility benchmark failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob('scheduled-visibility', job);
    job.start();
  }

  runNow() { return this.visibility.enqueue(); }

  private enqueueScheduled() {
    const runId = `scheduled-visibility-${Math.floor(Date.now() / 60000)}`;
    return this.visibility.enqueue(runId);
  }
}
