import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Connection, Model, Types } from 'mongoose';
import { InjectConnection } from '@nestjs/mongoose';
import { CronJob } from 'cron';
import { AnalysisScheduler } from '../analysis/analysis.scheduler';
import { CollectionScheduler } from '../collection/collection.scheduler';
import { ExportsScheduler } from '../exports/exports.scheduler';
import { VisibilityScheduler } from '../visibility/visibility.scheduler';
import { ScheduledTask, ScheduledTaskDocument, ScheduledTaskName, SCHEDULED_TASKS } from './scheduled-task.schema';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class ScheduledTaskService implements OnModuleInit {
  private readonly logger = new Logger(ScheduledTaskService.name);
  private syncing = false;

  constructor(
    @InjectModel(ScheduledTask.name) private readonly tasks: Model<ScheduledTaskDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly collection: CollectionScheduler,
    private readonly analysis: AnalysisScheduler,
    private readonly visibility: VisibilityScheduler,
    private readonly exports: ExportsScheduler,
  ) {}

  async onModuleInit() {
    await this.sync();
    const refresh = CronJob.from({ cronTime: '*/30 * * * * *', onTick: () => void this.sync().catch((error) => this.logger.error(`Schedule configuration sync failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.registry.addCronJob('schedule-config-refresh', refresh);
    refresh.start();
  }

  async list() {
    return this.tasks.find({ workspaceId: new Types.ObjectId(WorkspaceContext.currentWorkspaceId()) }).sort({ task: 1 }).select('task cronExpression timeZone enabled updatedAt').lean();
  }

  async update(task: ScheduledTaskName, input: { cronExpression: string; timeZone: string; enabled: boolean }) {
    this.validateSchedule(input.cronExpression, input.timeZone);
    const workspaceId = new Types.ObjectId(WorkspaceContext.currentWorkspaceId());
    const result = await this.tasks.findOneAndUpdate(
      { task, workspaceId },
      { $set: { ...input, workspaceId } },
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
      await this.ensureWorkspaceSchedules();
      const tasks = await this.tasks.collection.find({}).toArray();
      for (const task of tasks) {
        this.validateSchedule(task.cronExpression, task.timeZone);
        switch (task.task) {
          case 'collection': this.collection.configureSchedule(task.cronExpression, task.timeZone, task.enabled, String(task.workspaceId ?? DEFAULT_WORKSPACE_ID)); break;
          case 'analysis': this.analysis.configureSchedule(task.cronExpression, task.timeZone, task.enabled, String(task.workspaceId ?? DEFAULT_WORKSPACE_ID)); break;
          case 'visibility': this.visibility.configureSchedule(task.cronExpression, task.timeZone, task.enabled, String(task.workspaceId ?? DEFAULT_WORKSPACE_ID)); break;
          case 'export': this.exports.configureSchedule(task.cronExpression, task.timeZone, task.enabled, String(task.workspaceId ?? DEFAULT_WORKSPACE_ID)); break;
        }
      }
    } catch (error) {
      this.logger.error(`Schedule configuration sync failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw error;
    } finally {
      this.syncing = false;
    }
  }

  private async ensureWorkspaceSchedules() {
    const timezone = this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kolkata';
    const defaults = [
      { task: 'collection', cronExpression: this.config.get<string>('COLLECTION_CRON') ?? '0 0 3 * * *', enabled: true },
      { task: 'analysis', cronExpression: this.config.get<string>('ANALYSIS_CRON') ?? '*/15 * * * *', enabled: Boolean(this.config.get<string>('ANALYSIS_CRON')) },
      { task: 'visibility', cronExpression: this.config.get<string>('VISIBILITY_CRON') ?? '0 9 * * 1', enabled: Boolean(this.config.get<string>('VISIBILITY_CRON')) },
      { task: 'export', cronExpression: this.config.get<string>('EXPORT_CRON') ?? '0 5 * * 0', enabled: true },
    ] as const;
    const workspaceIds = await this.connection.collection('workspaces').find({}, { projection: { _id: 1 } }).toArray();
    if (!workspaceIds.some(({ _id }) => String(_id) === DEFAULT_WORKSPACE_ID)) {
      workspaceIds.push({ _id: new Types.ObjectId(DEFAULT_WORKSPACE_ID) });
    }
    for (const { _id: workspaceId } of workspaceIds) {
      for (const task of defaults) {
        await this.tasks.collection.updateOne(
          { workspaceId, task: task.task },
          { $setOnInsert: { ...task, timeZone: timezone, workspaceId } },
          { upsert: true },
        );
      }
    }
  }

  isTaskName(value: string): value is ScheduledTaskName {
    return (SCHEDULED_TASKS as readonly string[]).includes(value);
  }
}
