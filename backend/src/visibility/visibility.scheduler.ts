import { Injectable, Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { VisibilityService } from './visibility.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Injectable()
export class VisibilityScheduler {
  private readonly logger = new Logger(VisibilityScheduler.name);
  constructor(private readonly scheduler: SchedulerRegistry, private readonly visibility: VisibilityService) {}

  configureSchedule(cronExpression: string, timeZone: string, enabled: boolean, workspaceId = DEFAULT_WORKSPACE_ID) {
    const name = `scheduled-visibility-${workspaceId}`;
    if (this.scheduler.doesExist('cron', name)) this.scheduler.deleteCronJob(name);
    if (!enabled) return;
    const job = CronJob.from({ cronTime: cronExpression, timeZone, onTick: () => void WorkspaceContext.runWorkspace(workspaceId, () => this.enqueueScheduled()).catch((error) => this.logger.error(`Scheduled visibility benchmark failed: ${error instanceof Error ? error.message : 'unknown error'}`)) });
    this.scheduler.addCronJob(name, job);
    job.start();
  }

  runNow() { return this.visibility.enqueue(); }

  private enqueueScheduled() {
    const workspaceId = WorkspaceContext.currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    const runId = `scheduled-visibility-${workspaceId}-${Math.floor(Date.now() / 60000)}`;
    return this.visibility.enqueue(runId);
  }
}
