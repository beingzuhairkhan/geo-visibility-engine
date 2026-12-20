import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { CollectionService } from './collection.service';

@Processor('collection-queue', { concurrency: 3 })
export class CollectionProcessor extends WorkerHost {
  constructor(private collection: CollectionService) { super(); }
  async process(job: Job<{ runId: string; queries: string[]; sources: string[] }>) {
    if (job.name !== 'collect') throw new Error(`Unsupported collection job: ${job.name}`);
    await job.updateProgress(5);
    const result = await this.collection.run(job.data.queries, job.data.sources, job.data.runId);
    await job.updateProgress(100);
    return result;
  }
}
