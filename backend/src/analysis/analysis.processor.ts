import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Model } from 'mongoose';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { ANALYSIS_PROMPT_VERSION, GroqService } from '../ai/groq.service';
import { QuestionGroup, QuestionGroupDocument, QuestionOccurrence, QuestionOccurrenceDocument } from '../questions/question.schema';
import { createHash } from 'node:crypto';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';

@Processor('analysis-queue', { concurrency: 2 })
export class AnalysisProcessor extends WorkerHost {
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, private groq: GroqService, @InjectQueue('question-grouping-queue') private grouping: Queue) { super(); }
  async process(job: Job<{ signalId: string; workspaceId?: string }>) {
    const workspaceId = job.data.workspaceId ?? DEFAULT_WORKSPACE_ID;
    return WorkspaceContext.runWorkspace(workspaceId, async () => {
    const signal = await this.signals.findOneAndUpdate({ _id: job.data.signalId, processingStatus: { $in: [ProcessingStatus.PENDING, ProcessingStatus.FAILED, ProcessingStatus.RETRYING] } }, { $set: { processingStatus: ProcessingStatus.PROCESSING, workerId: String(job.id), lockedAt: new Date(), leaseExpiresAt: new Date(Date.now() + 120000) }, $inc: { attemptCount: 1 } }, { new: true });
    if (!signal) return { skipped: true, reason: 'already claimed or unavailable' };
    try {
      const result = await this.groq.analyzeSignal({ title: signal.title, snippet: signal.snippet, sourceUrl: signal.sourceUrl });
      await this.signals.updateOne({ _id: signal._id, workerId: String(job.id) }, { $set: { processingStatus: ProcessingStatus.COMPLETED, analysis: result.analysis, analysisModel: result.model, analysisLatencyMs: result.latencyMs, analysisPromptVersion: ANALYSIS_PROMPT_VERSION, analysisPromptTokens: result.promptTokens, analysisCompletionTokens: result.completionTokens }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
      for (const question of result.analysis.questions) {
        const normalizedQuestion = question.normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
        if (normalizedQuestion.length < 8) continue;
        const groupId = createHash('sha256').update(normalizedQuestion).digest('hex').slice(0, 24);
        await this.grouping.add('upsert-question', { groupId, normalizedQuestion, question, signalId: String(signal._id), workspaceId, platform: signal.sourcePlatform, sourceUrl: signal.sourceUrl, observedAt: signal.lastCollectedAt ?? signal.lastSeenAt, brands: result.analysis.brands, painPoints: result.analysis.painPoints, purchaseIntent: result.analysis.purchaseIntent }, { jobId: `${job.id}-${groupId}`, attempts: 3, backoff: { type: 'exponential', delay: 1000 } });
      }
      return { analyzed: true, questions: result.analysis.questions.length, model: result.model, latencyMs: result.latencyMs };
    } catch (error) {
      await this.signals.updateOne({ _id: signal._id, workerId: String(job.id) }, { $set: { processingStatus: ProcessingStatus.FAILED }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
      throw error;
    }
    });
  }
}

@Processor('question-grouping-queue', { concurrency: 4 })
export class QuestionGroupingProcessor extends WorkerHost {
  constructor(@InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(QuestionOccurrence.name) private occurrences: Model<QuestionOccurrenceDocument>, private groq: GroqService) { super(); }
  async process(job: Job<{ groupId: string; normalizedQuestion: string; question: string; signalId: string; workspaceId?: string; platform: string; sourceUrl?: string; observedAt?: Date; brands: string[]; painPoints: string[]; purchaseIntent: number }>) {
    const workspaceId = job.data.workspaceId ?? DEFAULT_WORKSPACE_ID;
    return WorkspaceContext.runWorkspace(workspaceId, async () => {
    const data = job.data;
    const exact = await this.groups.findOne({ normalizedQuestion: data.normalizedQuestion }).select('groupId').lean();
    let groupId = exact?.groupId ?? data.groupId;
    if (!exact) {
      const recent = await this.groups.find().select('groupId canonicalQuestion normalizedQuestion').sort({ latestDate: -1 }).limit(300).lean();
      const questionTokens = new Set(data.normalizedQuestion.split(/\s+/).filter((token) => token.length >= 3));
      const candidates = recent.map((group) => {
        const tokens = new Set(group.normalizedQuestion.split(/\s+/).filter((token) => token.length >= 3));
        const intersection = [...questionTokens].filter((token) => tokens.has(token)).length;
        const score = intersection / Math.max(1, questionTokens.size + tokens.size - intersection);
        return { groupId: group.groupId, canonicalQuestion: group.canonicalQuestion, score };
      }).filter((candidate) => candidate.score >= 0.3).sort((a, b) => b.score - a.score).slice(0, 5);
      const semanticMatch = await this.groq.matchQuestionGroup(data.question, candidates);
      if (semanticMatch) groupId = semanticMatch;
    }
    await this.occurrences.updateOne({ groupId, signalId: data.signalId }, { $setOnInsert: { groupId, signalId: data.signalId } }, { upsert: true });
    const query = { groupId };
    await this.groups.updateOne(query, { $setOnInsert: { groupId, normalizedQuestion: data.normalizedQuestion, canonicalQuestion: data.question, firstSeenAt: data.observedAt }, $max: { latestDate: data.observedAt ?? new Date() }, $set: { category: 'hair_care', intent: data.purchaseIntent >= 0.55 ? 'purchase' : 'informational', purchaseIntentScore: data.purchaseIntent }, $addToSet: { alternativeQuestions: data.question, sourcePlatforms: data.platform, exampleUrls: { $each: data.sourceUrl ? [data.sourceUrl] : [] }, relatedBrands: { $each: data.brands }, painPoints: { $each: data.painPoints } } }, { upsert: true });
    const mentions = await this.occurrences.countDocuments(query);
    const group = await this.groups.findOne(query).select('latestDate sourcePlatforms purchaseIntentScore').lean();
    const latestTimestamp = group?.latestDate?.getTime() ?? Date.now();
    const ageDays = Math.max(0, (Date.now() - latestTimestamp) / 86400000);
    const recencyScore = Math.exp(-ageDays / 30);
    const frequencyScore = Math.log1p(mentions);
    const sourceDiversity = group?.sourcePlatforms?.length ?? 0;
    const priorityScore = frequencyScore * 35 + Math.min(sourceDiversity, 5) * 4 + (group?.purchaseIntentScore ?? 0) * 20 + recencyScore * 25;
    await this.groups.updateOne(query, { $set: { mentions, recencyScore, frequencyScore, sourceDiversity, priorityScore } });
    return { groupId };
    });
  }
}
