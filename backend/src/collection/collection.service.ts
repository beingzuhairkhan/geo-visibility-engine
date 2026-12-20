import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CollectedSignal, CollectedSignalDocument } from './collected-signal.schema';
import { contentHash, stableSignalKey } from './identity';
import { CollectionRun, CollectionRunDocument } from './collection.schema';
import { SerperIndexedSearchProvider } from '../data-sources/serper.provider';
import { SerpApiProvider, SerpSurface } from '../data-sources/serpapi.provider';

@Injectable()
export class CollectionService {
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(CollectionRun.name) private runs: Model<CollectionRunDocument>, private serper: SerperIndexedSearchProvider, private serpapi: SerpApiProvider, @InjectQueue('collection-queue') private queue: Queue) {}
  async enqueue(queries: string[], sources: string[], idempotencyKey?: string) {
    const runId = idempotencyKey ? createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 40) : randomUUID();
    const job = await this.queue.add('collect', { runId, queries, sources }, { jobId: runId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
    return { runId, jobId: job.id, status: await job.getState() };
  }
  async jobStatus(jobId: string) { const job = await this.queue.getJob(jobId); if (!job) return null; return { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason }; }
  async run(queries: string[], sources: string[], runId: string) {
    const startedAt = new Date();
    const run = await this.runs.findOneAndUpdate({ runId }, { $set: { startedAt, status: 'RUNNING', queries, sourcesAttempted: sources, errors: [], recordsCollected: 0, newRecords: 0, duplicateRecords: 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    let recordsCollected = 0, newRecords = 0, duplicateRecords = 0; const errors: string[] = [];
    for (const query of queries) {
      for (const source of sources) try {
        const results = source === 'serper' ? await this.serper.search(query) : await this.serpapi.search(source as SerpSurface, query); recordsCollected += results.length;
        for (const item of results) {
          const now = new Date(); const identityKey = stableSignalKey(item.sourcePlatform, item.externalId, item.canonicalUrl);
          const hash = contentHash(item.title, undefined, item.snippet);
          const identityFilters: Record<string, unknown>[] = [{ identityKey }];
          if (item.canonicalUrl) identityFilters.push({ sourcePlatform: item.sourcePlatform, canonicalUrl: item.canonicalUrl });
          if (item.externalId) identityFilters.push({ sourcePlatform: item.sourcePlatform, externalId: item.externalId });
          try {
            const outcome = await this.signals.updateOne({ $or: identityFilters }, { $setOnInsert: { ...item, identityKey, contentHash: hash, firstSeenAt: now, processingStatus: 'PENDING', observationCount: 0 }, $set: { lastSeenAt: now, lastCollectedAt: now, provider: item.provider, keyword: query }, $inc: { observationCount: 1 } }, { upsert: true });
            if (outcome.upsertedCount) newRecords++; else duplicateRecords++;
          } catch (error: any) {
            if (error?.code === 11000) { duplicateRecords++; await this.signals.updateOne({ $or: identityFilters }, { $set: { lastSeenAt: now, lastCollectedAt: now }, $inc: { observationCount: 1 } }); }
            else throw error;
          }
        }
      } catch (error: any) { errors.push(`${source}/${query}: ${error?.message ?? 'provider error'}`); }
    }
    const status = errors.length === 0 ? 'COMPLETED' : (recordsCollected > 0 ? 'PARTIAL' : 'FAILED');
    await this.runs.updateOne({ _id: run._id }, { $set: { status, completedAt: new Date(), recordsCollected, newRecords, duplicateRecords, errors } });
    if (status === 'FAILED') throw new Error(errors.join('; ') || 'All collection queries failed');
    return { runId, status, recordsCollected, newRecords, duplicateRecords, errors };
  }
  async listSignals(page = 1, limit = 25) { const safeLimit = Math.min(Math.max(limit, 1), 100); const [items, total] = await Promise.all([this.signals.find().sort({ lastSeenAt: -1 }).skip((page - 1) * safeLimit).limit(safeLimit).lean(), this.signals.countDocuments()]); return { items, total, page, limit: safeLimit }; }
  async listRuns(page = 1, limit = 25) { const safeLimit = Math.min(Math.max(limit, 1), 100); const [items, total] = await Promise.all([this.runs.find().sort({ startedAt: -1 }).skip((page - 1) * safeLimit).limit(safeLimit).lean(), this.runs.countDocuments()]); return { items, total, page, limit: safeLimit }; }
}
