import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { CollectionService } from './collection.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Processor('collection-queue', { concurrency: 3 })
export class CollectionProcessor extends WorkerHost {
  constructor(private collection: CollectionService) { super(); }
  async process(job: Job<{ runId: string; queries: string[]; sources: string[]; workspaceId?: string }>) {
    if (job.name !== 'collect') throw new Error(`Unsupported collection job: ${job.name}`);
    return WorkspaceContext.runWorkspace(job.data.workspaceId ?? DEFAULT_WORKSPACE_ID, async () => {
      await job.updateProgress(5);
      const result = await this.collection.run(job.data.queries, job.data.sources, job.data.runId);
      await job.updateProgress(100);
      return result;
    });
  }
}
