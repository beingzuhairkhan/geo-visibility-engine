import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from './collected-signal.schema';
import { contentHash, isNearDuplicate, stableSignalKey } from './identity';
import { CollectionRun, CollectionRunDocument } from './collection.schema';
import { SerperIndexedSearchProvider } from '../data-sources/serper.provider';
import { SerpApiProvider, SerpSurface } from '../data-sources/serpapi.provider';
import { SignalObservation, SignalObservationDocument } from './signal-observation.schema';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { signalRejectionReason } from '../questions/question-quality';
import { warnRedisUnavailable } from '../security/redis-resilience';

@Injectable()
export class CollectionService {
  private readonly logger = new Logger(CollectionService.name);
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(CollectionRun.name) private runs: Model<CollectionRunDocument>, @InjectModel(SignalObservation.name) private observations: Model<SignalObservationDocument>, private serper: SerperIndexedSearchProvider, private serpapi: SerpApiProvider, @InjectQueue('collection-queue') private queue: Queue, @InjectQueue('analysis-queue') private analysisQueue: Queue) {}
  async enqueue(queries: string[], sources: string[], idempotencyKey?: string) {
    const workspaceId = WorkspaceContext.currentWorkspaceId();
    const runId = idempotencyKey ? createHash('sha256').update(`${workspaceId}:${idempotencyKey}`).digest('hex').slice(0, 40) : randomUUID();
    const existingRun = await this.runs.findOne({ runId }).lean();
    if (existingRun && ['COMPLETED', 'PARTIAL', 'FAILED'].includes(existingRun.status)) return { runId, jobId: `${workspaceId}-${runId}`, status: existingRun.status.toLowerCase(), alreadyProcessed: true };
    try {
      const job = await this.queue.add('collect', { runId, queries, sources, workspaceId }, { jobId: `${workspaceId}-${runId}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
      return { runId, jobId: job.id, status: await job.getState() };
    } catch (error) {
      warnRedisUnavailable(this.logger, 'collection was not queued', error);
      return { runId, jobId: null, status: 'unavailable', queued: false };
    }
  }
  private canAccessJob(job: { data?: { workspaceId?: string } }) {
    const scope = WorkspaceContext.filter();
    return !scope || String(job.data?.workspaceId ?? DEFAULT_WORKSPACE_ID) === String(scope.workspaceId);
  }
  async jobStatus(jobId: string) { const job = await this.queue.getJob(jobId); if (!job || !this.canAccessJob(job)) return null; return { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason, result: job.returnvalue }; }
  async listJobs(page = 1, limit = 25, state = 'active') {
    const allowed = ['active', 'waiting', 'completed', 'failed', 'delayed', 'paused']; const safeState = allowed.includes(state) ? state : 'active';
    const safePage = Math.min(100000, Math.max(1, Math.floor(page) || 1)); const safeLimit = Math.min(100, Math.max(1, Math.floor(limit) || 25));
    const jobs = await this.queue.getJobs([safeState as any], 0, 4999, true);
    const scoped = jobs.filter((job) => this.canAccessJob(job));
    const start = (safePage - 1) * safeLimit;
    return { items: await Promise.all(scoped.slice(start, start + safeLimit).map(async (job) => ({ jobId: job.id, name: job.name, status: await job.getState(), progress: job.progress, attemptsMade: job.attemptsMade, failedReason: job.failedReason, timestamp: job.timestamp }))), total: scoped.length, page: safePage, limit: safeLimit, state: safeState };
  }
  async getSignal(id: string) { return this.signals.findById(id).lean(); }
  async retryJob(jobId: string) { const job = await this.queue.getJob(jobId); if (!job || !this.canAccessJob(job)) return null; const state = await job.getState(); if (state !== 'failed') return { jobId, status: state, retried: false }; await job.retry('failed'); return { jobId, status: 'waiting', retried: true }; }
  async cancelJob(jobId: string) {
    const job = await this.queue.getJob(jobId); if (!job || !this.canAccessJob(job)) return null;
    const state = await job.getState();
    const runId = job.data.runId ?? jobId;
    if (state === 'active') { await this.runs.updateOne({ runId }, { $set: { cancelRequested: true } }); return { jobId, status: 'cancelling' }; }
    if (['waiting', 'delayed', 'paused', 'prioritized'].includes(state)) { await job.remove(); await this.runs.updateOne({ runId }, { $set: { status: 'CANCELLED', cancelRequested: false, completedAt: new Date() } }); return { jobId, status: 'cancelled' }; }
    return { jobId, status: state, cancelled: false };
  }
  async resumeJob(jobId: string) {
    const previous = await this.queue.getJob(jobId); if (!previous || !this.canAccessJob(previous)) return null;
    const state = await previous.getState();
    if (!['failed', 'completed'].includes(state)) return { jobId, status: state, resumed: false };
    if (state === 'failed') { await previous.retry('failed'); await this.runs.updateOne({ runId: previous.data.runId ?? jobId }, { $set: { status: 'RUNNING', cancelRequested: false }, $unset: { completedAt: 1 } }); return { jobId, status: 'waiting', resumed: true }; }
    const runId = `${previous.data.runId ?? jobId}-resume-${Date.now()}`;
    const resumedJobId = `${previous.data.workspaceId ?? DEFAULT_WORKSPACE_ID}-${runId}`;
    try {
      const job = await this.queue.add('collect', { ...previous.data, runId }, { jobId: resumedJobId, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 2000 }, removeOnFail: false });
      return { jobId: job.id, status: await job.getState(), resumed: true };
    } catch (error) {
      warnRedisUnavailable(this.logger, 'collection resume was not queued', error);
      return { jobId: null, status: 'unavailable', resumed: false };
    }
  }
  async run(queries: string[], sources: string[], runId: string) {
    const startedAt = new Date();
    const run = await this.runs.findOneAndUpdate({ runId }, { $set: { startedAt, status: 'RUNNING', queries, sourcesAttempted: sources, errors: [], recordsCollected: 0, newRecords: 0, duplicateRecords: 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    let recordsCollected = 0, newRecords = 0, duplicateRecords = 0; const errors: string[] = [];
    const stored = await this.signals.find({ processingStatus: { $ne: ProcessingStatus.SKIPPED } }).select('title snippet keyword sourceUrl canonicalUrl').lean();
    for (const signal of stored) {
      const text = `${signal.title ?? ''} ${signal.snippet ?? ''} ${signal.keyword ?? ''}`;
      const rejectionReason = signalRejectionReason(text, signal.sourceUrl ?? signal.canonicalUrl);
      if (rejectionReason) {
        await this.signals.updateOne({ _id: (signal as any)._id }, { $set: { processingStatus: ProcessingStatus.SKIPPED, rejectionReason, rejectedAt: startedAt }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
      }
    }
    const providerResults: Record<string, number> = {};
    for (const query of queries) {
      if ((await this.runs.exists({ runId, cancelRequested: true }))) { await this.runs.updateOne({ runId }, { $set: { status: 'CANCELLED', completedAt: new Date(), cancelRequested: false, recordsCollected, newRecords, duplicateRecords, errors } }); return { runId, status: 'CANCELLED', recordsCollected, newRecords, duplicateRecords, errors }; }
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
        const serpApiSurface: SerpSurface = source === 'serpapi' ? 'google' : source as SerpSurface;
        let results;
        if (source === 'serper') {
          results = await this.serper.search(query);
        } else if (source === 'serpapi') {
          try {
            results = await this.serpapi.search(serpApiSurface, query);
          } catch (firstError) {
            this.logger.error(`SerpApi search failed for "${query}" (attempt 1/2): ${firstError instanceof Error ? firstError.message : String(firstError)}`);
            results = await this.serpapi.search(serpApiSurface, query);
          }
        } else {
          results = await this.serpapi.search(serpApiSurface, query);
        }
        recordsCollected += results.length;
        providerResults[source] = (providerResults[source] ?? 0) + results.length;
        this.logger.log(`${source} returned ${results.length} results for "${query}"`);
        for (const item of results) {
          const now = new Date();
          const rejectionReason = signalRejectionReason(`${item.title ?? ''} ${item.snippet ?? ''} ${query}`, item.sourceUrl ?? item.canonicalUrl);
          if (rejectionReason) {
            const rejectedHash = contentHash(item.title, undefined, item.snippet);
            const rejectedKey = stableSignalKey(item.sourcePlatform, item.externalId, item.canonicalUrl, `${rejectedHash}:${item.provider}`);
            await this.signals.updateOne({ identityKey: rejectedKey }, {
              $setOnInsert: { ...item, sourceUrl: item.sourceUrl ?? item.canonicalUrl, identityKey: rejectedKey, contentHash: rejectedHash, firstSeenAt: now, lastSeenAt: now, lastCollectedAt: now, keyword: query, observationCount: 0, processingStatus: ProcessingStatus.SKIPPED, rejectionReason, rejectedAt: now },
            }, { upsert: true });
            await this.signals.updateOne({ identityKey: rejectedKey }, { $set: { processingStatus: ProcessingStatus.SKIPPED, rejectionReason, rejectedAt: now }, $addToSet: { providers: item.provider } });
            continue;
          }
          const hash = contentHash(item.title, undefined, item.snippet);
          const identityKey = stableSignalKey(item.sourcePlatform, item.externalId, item.canonicalUrl, `${hash}:${item.provider}`);
          const identityFilters: Record<string, unknown>[] = [{ identityKey }];
          if (item.canonicalUrl) identityFilters.push({ sourcePlatform: item.sourcePlatform, canonicalUrl: item.canonicalUrl });
          if (item.externalId) identityFilters.push({ sourcePlatform: item.sourcePlatform, externalId: item.externalId });
          // Cross-provider exact-text deduplication is applied only to substantive excerpts;
          // titles alone are not enough evidence that two discussions are the same.
          if ((item.snippet?.trim().length ?? 0) >= 100) identityFilters.push({ contentHash: hash, snippet: { $exists: true, $ne: '' } });
          if ((item.snippet?.trim().length ?? 0) >= 160) {
            const candidates = await this.signals.find({
              contentHash: { $ne: hash },
              snippet: { $exists: true, $ne: '' },
              lastSeenAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) },
            }).select('identityKey snippet').sort({ lastSeenAt: -1 }).limit(500).lean();
            const match = candidates.find((candidate) => isNearDuplicate(item.snippet, candidate.snippet));
            if (match) identityFilters.push({ identityKey: match.identityKey });
          }
          let observationIdentityKey = identityKey;
          try {
            const outcome = await this.signals.updateOne({ $or: identityFilters }, { $setOnInsert: { ...item, sourceUrl: item.sourceUrl ?? item.canonicalUrl, identityKey, contentHash: hash, firstSeenAt: now, processingStatus: ProcessingStatus.PENDING, observationCount: 0, lastSeenAt: now, lastCollectedAt: now, keyword: query, providers: [item.provider] } }, { upsert: true });
            if (outcome.upsertedCount) {
              newRecords++;
              try {
                await this.analysisQueue.add('analyze-signal', { signalId: String(outcome.upsertedId), workspaceId: WorkspaceContext.currentWorkspaceId() }, { jobId: `signal-${WorkspaceContext.currentWorkspaceId()}-${outcome.upsertedId}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: false });
              } catch (error) {
                warnRedisUnavailable(this.logger, 'new signals remain pending analysis until the queue is available', error);
              }
            } else duplicateRecords++;
            await this.signals.updateOne({ $or: identityFilters }, { $set: { sourceUrl: item.sourceUrl ?? item.canonicalUrl, lastSeenAt: now, lastCollectedAt: now }, $addToSet: { providers: item.provider } });
          } catch (error: any) {
            if (error?.code === 11000) { duplicateRecords++; await this.signals.updateOne({ $or: identityFilters }, { $set: { sourceUrl: item.sourceUrl ?? item.canonicalUrl, lastSeenAt: now, lastCollectedAt: now }, $addToSet: { providers: item.provider } }); }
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
      } catch (error: any) {
        const detail = error instanceof Error ? error.message : String(error ?? 'provider error');
        errors.push(`${source}/${query}: ${detail}`);
        this.logger.error(`${source} search failed for "${query}": ${detail}`);
      }
    }
    if (await this.runs.exists({ runId, cancelRequested: true })) { await this.runs.updateOne({ _id: run._id }, { $set: { status: 'CANCELLED', completedAt: new Date(), cancelRequested: false, recordsCollected, newRecords, duplicateRecords, errors } }); return { runId, status: 'CANCELLED', recordsCollected, newRecords, duplicateRecords, errors }; }
    const status = errors.length === 0 ? 'COMPLETED' : (recordsCollected > 0 ? 'PARTIAL' : 'FAILED');
    await this.runs.updateOne({ _id: run._id }, { $set: { status, completedAt: new Date(), recordsCollected, newRecords, duplicateRecords, errors } });
    if (status === 'FAILED') throw new Error(errors.join('; ') || 'All collection queries failed');
    return { runId, status, recordsCollected, newRecords, duplicateRecords, providerResults, errors };
  }
  async listSignals(page = 1, limit = 25) { const safePage = Math.min(Math.max(Math.floor(page) || 1, 1), 100000); const safeLimit = Math.min(Math.max(Math.floor(limit) || 25, 1), 100); const [signals, total] = await Promise.all([this.signals.find().sort({ lastSeenAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(), this.signals.countDocuments()]); const items = signals.map((signal) => ({ ...signal, sourceUrl: signal.sourceUrl ?? signal.canonicalUrl, providers: signal.providers?.length ? signal.providers : [signal.provider] })); return { items, total, page: safePage, limit: safeLimit }; }
  async listRuns(page = 1, limit = 25) { const safePage = Math.min(Math.max(Math.floor(page) || 1, 1), 100000); const safeLimit = Math.min(Math.max(Math.floor(limit) || 25, 1), 100); const [items, total] = await Promise.all([this.runs.find().sort({ startedAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(), this.runs.countDocuments()]); return { items, total, page: safePage, limit: safeLimit }; }
}
