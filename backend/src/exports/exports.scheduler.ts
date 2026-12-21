import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ExportsService } from './exports.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class ExportsScheduler implements OnModuleInit {
  private readonly logger = new Logger(ExportsScheduler.name);
  private generating = false;
  constructor(private readonly config: ConfigService, private readonly scheduler: SchedulerRegistry, private readonly exports: ExportsService) {}

  onModuleInit() {
    this.configureSchedule(this.config.get<string>('EXPORT_CRON') ?? '0 5 * * 1', this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata', true, DEFAULT_WORKSPACE_ID);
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
    if (this.generating) return { status: 'skipped', reason: 'export already in progress' };
    this.generating = true;
    try {
      await this.exports.questionsCsv();
      await this.exports.shareOfVoiceCsv();
      const content = await this.exports.contentFiles();
      if (content.available < content.required) {
        throw new Error(`Scheduled exports are incomplete: ${content.available}/${content.required} source-backed content drafts are available`);
      }
      this.logger.log('Scheduled output exports refreshed');
      return { status: 'completed', content };
    } catch (error) {
      this.logger.error(`Scheduled output export failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    } finally {
      this.generating = false;
    }
  }
}
