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
import { SignalObservation, SignalObservationDocument } from './signal-observation.schema';

@Injectable()
export class CollectionService {
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(CollectionRun.name) private runs: Model<CollectionRunDocument>, @InjectModel(SignalObservation.name) private observations: Model<SignalObservationDocument>, private serper: SerperIndexedSearchProvider, private serpapi: SerpApiProvider, @InjectQueue('collection-queue') private queue: Queue, @InjectQueue('analysis-queue') private analysisQueue: Queue) {}
  async enqueue(queries: string[], sources: string[], idempotencyKey?: string) {
    const runId = idempotencyKey ? createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 40) : randomUUID();
    const existingRun = await this.runs.findOne({ runId }).lean();
    if (existingRun && ['COMPLETED', 'PARTIAL', 'FAILED'].includes(existingRun.status)) return { runId, jobId: runId, status: existingRun.status.toLowerCase(), alreadyProcessed: true };
    const job = await this.queue.add('collect', { runId, queries, sources }, { jobId: runId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
    return { runId, jobId: job.id, status: await job.getState() };
  }
  async jobStatus(jobId: string) { const job = await this.queue.getJob(jobId); if (!job) return null; return { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason }; }
  async listJobs(page = 1, limit = 25, state = 'active') {
    const allowed = ['active', 'waiting', 'completed', 'failed', 'delayed', 'paused']; const safeState = allowed.includes(state) ? state : 'active';
    const safePage = Math.min(100000, Math.max(1, Math.floor(page) || 1)); const safeLimit = Math.min(100, Math.max(1, Math.floor(limit) || 25));
    const start = (safePage - 1) * safeLimit; const jobs = await this.queue.getJobs([safeState as any], start, start + safeLimit - 1, true);
    return { items: await Promise.all(jobs.map(async (job) => ({ jobId: job.id, name: job.name, status: await job.getState(), progress: job.progress, attemptsMade: job.attemptsMade, failedReason: job.failedReason, timestamp: job.timestamp }))), page: safePage, limit: safeLimit, state: safeState };
  }
  async getSignal(id: string) { return this.signals.findById(id).lean(); }
  async retryJob(jobId: string) { const job = await this.queue.getJob(jobId); if (!job) return null; const state = await job.getState(); if (state !== 'failed') return { jobId, status: state, retried: false }; await job.retry('failed'); return { jobId, status: 'waiting', retried: true }; }
  async run(queries: string[], sources: string[], runId: string) {
    const startedAt = new Date();
    const run = await this.runs.findOneAndUpdate({ runId }, { $set: { startedAt, status: 'RUNNING', queries, sourcesAttempted: sources, errors: [], recordsCollected: 0, newRecords: 0, duplicateRecords: 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    let recordsCollected = 0, newRecords = 0, duplicateRecords = 0; const errors: string[] = [];
    for (const query of queries) {
      for (const source of sources) try {
        if (source === 'google_trends') {
          const points = await this.serpapi.trends(query);
          for (const point of points) {
            const date = point.timestamp ? new Date(point.timestamp * 1000) : new Date(point.date);
            if (Number.isNaN(date.getTime())) continue;
            const now = new Date();
            const identityKey = stableSignalKey('google_trends', undefined, `${query}:${date.toISOString()}`, `${point.query}:${point.interest ?? 'null'}`);
            const hash = contentHash(point.query, undefined, `${date.toISOString()} ${point.interest ?? 'null'}`);
            await this.signals.updateOne({ identityKey }, { $setOnInsert: { sourcePlatform: 'google_trends', provider: 'serpapi', collectionMethod: 'google_trends', keyword: query, title: point.query, contentType: 'search_interest_timeseries', metadata: { dataNature: 'normalized_search_interest_index', interest: point.interest, date: date.toISOString(), sourceNote: 'Search interest index; not search volume or discussion count' }, identityKey, contentHash: hash, firstSeenAt: now, observationCount: 0, processingStatus: 'COMPLETED' }, $set: { lastSeenAt: now, lastCollectedAt: now } }, { upsert: true });
            await this.observations.updateOne({ identityKey, runId, provider: 'serpapi', keyword: query }, { $setOnInsert: { identityKey, runId, provider: 'serpapi', collectionMethod: 'google_trends', keyword: query, observedAt: now, contentHash: hash } }, { upsert: true });
            const observationCount = await this.observations.countDocuments({ identityKey });
            await this.signals.updateOne({ identityKey }, { $set: { observationCount } });
          }
          recordsCollected += points.length;
          continue;
        }
        const results = source === 'serper' ? await this.serper.search(query) : await this.serpapi.search(source as SerpSurface, query); recordsCollected += results.length;
        for (const item of results) {
          const now = new Date();
          const hash = contentHash(item.title, undefined, item.snippet);
          const identityKey = stableSignalKey(item.sourcePlatform, item.externalId, item.canonicalUrl, `${hash}:${item.provider}`);
          const identityFilters: Record<string, unknown>[] = [{ identityKey }];
          if (item.canonicalUrl) identityFilters.push({ sourcePlatform: item.sourcePlatform, canonicalUrl: item.canonicalUrl });
          if (item.externalId) identityFilters.push({ sourcePlatform: item.sourcePlatform, externalId: item.externalId });
          // Cross-provider exact-text deduplication is applied only to substantive excerpts;
          // titles alone are not enough evidence that two discussions are the same.
          if ((item.snippet?.trim().length ?? 0) >= 100) identityFilters.push({ contentHash: hash, snippet: { $exists: true, $ne: '' } });
          let observationIdentityKey = identityKey;
          try {
            const outcome = await this.signals.updateOne({ $or: identityFilters }, { $setOnInsert: { ...item, identityKey, contentHash: hash, firstSeenAt: now, processingStatus: 'PENDING', observationCount: 0 }, $set: { lastSeenAt: now, lastCollectedAt: now, provider: item.provider, keyword: query } }, { upsert: true });
            if (outcome.upsertedCount) {
              newRecords++;
              await this.analysisQueue.add('analyze-signal', { signalId: String(outcome.upsertedId) }, { jobId: `signal-${outcome.upsertedId}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: false });
            } else duplicateRecords++;
          } catch (error: any) {
            if (error?.code === 11000) { duplicateRecords++; await this.signals.updateOne({ $or: identityFilters }, { $set: { lastSeenAt: now, lastCollectedAt: now } }); }
            else throw error;
          }
          const persistedSignal = await this.signals.findOne({ $or: identityFilters }).select('identityKey').lean();
          if (persistedSignal?.identityKey) observationIdentityKey = persistedSignal.identityKey;
          try {
            await this.observations.updateOne({ identityKey: observationIdentityKey, runId, provider: item.provider, keyword: query }, { $setOnInsert: { identityKey: observationIdentityKey, runId, provider: item.provider, collectionMethod: item.collectionMethod, keyword: query, observedAt: now, contentHash: hash } }, { upsert: true });
            const observationCount = await this.observations.countDocuments({ identityKey: observationIdentityKey });
            await this.signals.updateOne({ identityKey: observationIdentityKey }, { $set: { observationCount } });
          } catch (error: any) { if (error?.code !== 11000) throw error; }
        }
      } catch (error: any) { errors.push(`${source}/${query}: ${error?.message ?? 'provider error'}`); }
    }
    const status = errors.length === 0 ? 'COMPLETED' : (recordsCollected > 0 ? 'PARTIAL' : 'FAILED');
    await this.runs.updateOne({ _id: run._id }, { $set: { status, completedAt: new Date(), recordsCollected, newRecords, duplicateRecords, errors } });
    if (status === 'FAILED') throw new Error(errors.join('; ') || 'All collection queries failed');
    return { runId, status, recordsCollected, newRecords, duplicateRecords, errors };
  }
  async listSignals(page = 1, limit = 25) { const safePage = Math.min(Math.max(Math.floor(page) || 1, 1), 100000); const safeLimit = Math.min(Math.max(Math.floor(limit) || 25, 1), 100); const [items, total] = await Promise.all([this.signals.find().sort({ lastSeenAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(), this.signals.countDocuments()]); return { items, total, page: safePage, limit: safeLimit }; }
  async listRuns(page = 1, limit = 25) { const safePage = Math.min(Math.max(Math.floor(page) || 1, 1), 100000); const safeLimit = Math.min(Math.max(Math.floor(limit) || 25, 1), 100); const [items, total] = await Promise.all([this.runs.find().sort({ startedAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(), this.runs.countDocuments()]); return { items, total, page: safePage, limit: safeLimit }; }
}
