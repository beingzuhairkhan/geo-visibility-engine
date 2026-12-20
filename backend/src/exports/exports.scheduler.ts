import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ExportsService } from './exports.service';

@Injectable()
export class ExportsScheduler implements OnModuleInit {
  private readonly logger = new Logger(ExportsScheduler.name);
  constructor(private readonly config: ConfigService, private readonly scheduler: SchedulerRegistry, private readonly exports: ExportsService) {}

  onModuleInit() {
    this.configureSchedule(this.config.get<string>('EXPORT_CRON') ?? '0 5 * * 0', this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata', true);
  }

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean) {
    if (this.scheduler.doesExist('cron', 'weekly-output-exports')) this.scheduler.deleteCronJob('weekly-output-exports');
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void this.generate().catch((error) => this.logger.error(`Scheduled output export failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob('weekly-output-exports', job);
    job.start();
  }

  async generate() {
    try {
      await this.exports.questionsCsv();
      await this.exports.shareOfVoiceCsv();
      await this.exports.contentFiles();
      this.logger.log('Scheduled output exports refreshed');
      return { status: 'completed' };
    } catch (error) {
      this.logger.error(`Scheduled output export failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    }
  }
}
