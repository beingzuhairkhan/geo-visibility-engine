import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ExportsService } from './exports.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class ExportsScheduler implements OnModuleInit {
  private readonly logger = new Logger(ExportsScheduler.name);
  constructor(private readonly config: ConfigService, private readonly scheduler: SchedulerRegistry, private readonly exports: ExportsService) {}

  onModuleInit() {
    this.configureSchedule(this.config.get<string>('EXPORT_CRON') ?? '0 5 * * 0', this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata', true, DEFAULT_WORKSPACE_ID);
  }

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean, workspaceId = DEFAULT_WORKSPACE_ID) {
    const name = `weekly-output-exports-${workspaceId}`;
    if (this.scheduler.doesExist('cron', name)) this.scheduler.deleteCronJob(name);
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void WorkspaceContext.runWorkspace(workspaceId, () => this.generate()).catch((error) => this.logger.error(`Scheduled output export failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob(name, job);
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
