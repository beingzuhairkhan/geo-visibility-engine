import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Model } from 'mongoose';
import { CronJob } from 'cron';
import { AnalysisScheduler } from '../analysis/analysis.scheduler';
import { CollectionScheduler } from '../collection/collection.scheduler';
import { ExportsScheduler } from '../exports/exports.scheduler';
import { VisibilityScheduler } from '../visibility/visibility.scheduler';
import { ScheduledTask, ScheduledTaskDocument, ScheduledTaskName, SCHEDULED_TASKS } from './scheduled-task.schema';

@Injectable()
export class ScheduledTaskService implements OnModuleInit {
  private readonly logger = new Logger(ScheduledTaskService.name);
  private syncing = false;

  constructor(
    @InjectModel(ScheduledTask.name) private readonly tasks: Model<ScheduledTaskDocument>,
    private readonly config: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly collection: CollectionScheduler,
    private readonly analysis: AnalysisScheduler,
    private readonly visibility: VisibilityScheduler,
    private readonly exports: ExportsScheduler,
  ) {}

  async onModuleInit() {
    const timezone = this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata';
    const defaults = [
      { task: 'collection', cronExpression: this.config.get<string>('COLLECTION_CRON') ?? '0 0 3 * * *', enabled: true },
      { task: 'analysis', cronExpression: this.config.get<string>('ANALYSIS_CRON') ?? '*/15 * * * *', enabled: Boolean(this.config.get<string>('ANALYSIS_CRON')) },
      { task: 'visibility', cronExpression: this.config.get<string>('VISIBILITY_CRON') ?? '0 9 * * 1', enabled: Boolean(this.config.get<string>('VISIBILITY_CRON')) },
      { task: 'export', cronExpression: this.config.get<string>('EXPORT_CRON') ?? '0 5 * * 0', enabled: true },
    ] as const;
    for (const task of defaults) await this.tasks.updateOne({ task: task.task }, { $setOnInsert: { ...task, timeZone: timezone } }, { upsert: true });
    await this.sync();
    const refresh = CronJob.from({ cronTime: '*/30 * * * * *', onTick: () => void this.sync().catch((error) => this.logger.error(`Schedule configuration sync failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.registry.addCronJob('schedule-config-refresh', refresh);
    refresh.start();
  }

  async list() {
    return this.tasks.find().sort({ task: 1 }).select('task cronExpression timeZone enabled updatedAt').lean();
  }

  async update(task: ScheduledTaskName, input: { cronExpression: string; timeZone: string; enabled: boolean }) {
    this.validateSchedule(input.cronExpression, input.timeZone);
    const result = await this.tasks.findOneAndUpdate(
      { task },
      { $set: input },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    await this.sync();
    return result;
  }

  async runNow(task: ScheduledTaskName) {
    switch (task) {
      case 'collection': return this.collection.collectDaily();
      case 'analysis': return this.analysis.enqueuePending();
      case 'visibility': return this.visibility.runNow();
      case 'export': return this.exports.generate();
    }
  }

  private validateSchedule(cronExpression: string, timeZone: string) {
    try { CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => undefined }); }
    catch { throw new BadRequestException('Invalid cron expression or time zone'); }
  }

  private async sync() {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const tasks = await this.tasks.find().lean();
      for (const task of tasks) {
        this.validateSchedule(task.cronExpression, task.timeZone);
        switch (task.task) {
          case 'collection': this.collection.configureSchedule(task.cronExpression, task.timeZone, task.enabled); break;
          case 'analysis': this.analysis.configureSchedule(task.cronExpression, task.timeZone, task.enabled); break;
          case 'visibility': this.visibility.configureSchedule(task.cronExpression, task.timeZone, task.enabled); break;
          case 'export': this.exports.configureSchedule(task.cronExpression, task.timeZone, task.enabled); break;
        }
      }
    } catch (error) {
      this.logger.error(`Schedule configuration sync failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    } finally {
      this.syncing = false;
    }
  }

  isTaskName(value: string): value is ScheduledTaskName {
    return (SCHEDULED_TASKS as readonly string[]).includes(value);
  }
}
