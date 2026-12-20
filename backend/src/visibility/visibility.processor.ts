import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { VisibilityService } from './visibility.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
@Processor('visibility-queue', { concurrency: 1 })
export class VisibilityProcessor extends WorkerHost {
  constructor(private visibility: VisibilityService) { super(); }
  async process(job: Job<{ runId: string; workspaceId?: string }>) { if (job.name !== 'benchmark') throw new Error(`Unsupported visibility job: ${job.name}`); return WorkspaceContext.runWorkspace(job.data.workspaceId ?? DEFAULT_WORKSPACE_ID, async () => { await job.updateProgress(5); const result = await this.visibility.run(job.data.runId); await job.updateProgress(100); return result; }); }
}
