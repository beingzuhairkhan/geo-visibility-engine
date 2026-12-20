import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { CollectedSignal, CollectedSignalDocument } from './collected-signal.schema';
import { contentHash, stableSignalKey } from './identity';
import { CollectionRun, CollectionRunDocument } from './collection.schema';
import { SerperIndexedSearchProvider } from '../data-sources/serper.provider';

@Injectable()
export class CollectionService {
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(CollectionRun.name) private runs: Model<CollectionRunDocument>, private serper: SerperIndexedSearchProvider) {}
  async run(queries: string[]) {
    const runId = randomUUID(); const startedAt = new Date();
    const run = await this.runs.create({ runId, startedAt, status: 'RUNNING', queries });
    let recordsCollected = 0, newRecords = 0, duplicateRecords = 0; const errors: string[] = [];
    for (const query of queries) {
      try {
        const results = await this.serper.search(query); recordsCollected += results.length;
        for (const item of results) {
          const now = new Date(); const identityKey = stableSignalKey(item.sourcePlatform, item.externalId, item.canonicalUrl);
          const hash = contentHash(item.title, undefined, item.snippet);
          try {
            const outcome = await this.signals.updateOne({ identityKey }, { $setOnInsert: { ...item, identityKey, contentHash: hash, firstSeenAt: now, processingStatus: 'PENDING' }, $set: { lastSeenAt: now, provider: item.provider, keyword: query } }, { upsert: true });
            if (outcome.upsertedCount) newRecords++; else duplicateRecords++;
          } catch (error: any) {
            if (error?.code === 11000) { duplicateRecords++; await this.signals.updateOne({ identityKey }, { $set: { lastSeenAt: now } }); }
            else throw error;
          }
        }
      } catch (error: any) { errors.push(`${query}: ${error?.message ?? 'provider error'}`); }
    }
    const status = errors.length === 0 ? 'COMPLETED' : (recordsCollected > 0 ? 'PARTIAL' : 'FAILED');
    await this.runs.updateOne({ _id: run._id }, { $set: { status, completedAt: new Date(), recordsCollected, newRecords, duplicateRecords, errors } });
    return { runId, status, recordsCollected, newRecords, duplicateRecords, errors };
  }
  async listSignals(page = 1, limit = 25) { const safeLimit = Math.min(Math.max(limit, 1), 100); const [items, total] = await Promise.all([this.signals.find().sort({ lastSeenAt: -1 }).skip((page - 1) * safeLimit).limit(safeLimit).lean(), this.signals.countDocuments()]); return { items, total, page, limit: safeLimit }; }
  async listRuns(page = 1, limit = 25) { const safeLimit = Math.min(Math.max(limit, 1), 100); const [items, total] = await Promise.all([this.runs.find().sort({ startedAt: -1 }).skip((page - 1) * safeLimit).limit(safeLimit).lean(), this.runs.countDocuments()]); return { items, total, page, limit: safeLimit }; }
}
