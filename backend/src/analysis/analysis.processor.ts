import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Model } from 'mongoose';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { ANALYSIS_PROMPT_VERSION, GroqService } from '../ai/groq.service';
import { QuestionGroup, QuestionGroupDocument, QuestionOccurrence, QuestionOccurrenceDocument } from '../questions/question.schema';
import { createHash } from 'node:crypto';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { directSourceUrls, isHairFallGrowthSignal, isQuestionSupportedBySignal, isValidHairQuestion, normalizedQuestionForGrouping } from '../questions/question-quality';
import { warnRedisUnavailable } from '../security/redis-resilience';

@Processor('analysis-queue', { concurrency: 2 })
export class AnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalysisProcessor.name);
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, private groq: GroqService, @InjectQueue('question-grouping-queue') private grouping: Queue) { super(); }
  async process(job: Job<{ signalId: string; workspaceId?: string }>) {
    const workspaceId = job.data.workspaceId ?? DEFAULT_WORKSPACE_ID;
    return WorkspaceContext.runWorkspace(workspaceId, async () => {
    const signal = await this.signals.findOneAndUpdate({ _id: job.data.signalId, processingStatus: { $in: [ProcessingStatus.PENDING, ProcessingStatus.FAILED, ProcessingStatus.RETRYING] } }, { $set: { processingStatus: ProcessingStatus.PROCESSING, workerId: String(job.id), lockedAt: new Date(), leaseExpiresAt: new Date(Date.now() + 120000) }, $inc: { attemptCount: 1 } }, { new: true });
    if (!signal) return { skipped: true, reason: 'already claimed or unavailable' };
    const text = `${signal.title ?? ''} ${signal.snippet ?? ''} ${signal.keyword ?? ''}`;
    if (!isHairFallGrowthSignal(text) || !signal.sourceUrl) {
      await this.signals.updateOne({ _id: signal._id, workerId: String(job.id) }, { $set: { processingStatus: ProcessingStatus.SKIPPED, rejectionReason: signal.sourceUrl ? 'Not relevant to hair fall or hair growth' : 'Missing direct source URL', rejectedAt: new Date() }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
      return { skipped: true, reason: 'not relevant or missing source URL' };
    }
    try {
      const result = await this.groq.analyzeSignal({ title: signal.title, snippet: signal.snippet, sourceUrl: signal.sourceUrl });
      await this.signals.updateOne({ _id: signal._id, workerId: String(job.id) }, { $set: { processingStatus: ProcessingStatus.COMPLETED, analysis: result.analysis, analysisProvider: result.provider, analysisModel: result.model, analysisLatencyMs: result.latencyMs, analysisPromptVersion: ANALYSIS_PROMPT_VERSION, analysisPromptTokens: result.promptTokens, analysisCompletionTokens: result.completionTokens }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1, analysisError: 1, analysisErrorStack: 1 } });
      const sourceUrl = directSourceUrls(signal.sourceUrl ? [signal.sourceUrl] : [])[0];
      let groupingSkipped = 0;
      for (const question of result.analysis.questions) {
        if (!sourceUrl || !isQuestionSupportedBySignal(question, `${signal.title ?? ''} ${signal.snippet ?? ''}`)) continue;
        const normalizedQuestion = normalizedQuestionForGrouping(question);
        if (normalizedQuestion.length < 8) continue;
        const groupId = createHash('sha256').update(normalizedQuestion).digest('hex').slice(0, 24);
        try {
          await this.grouping.add('upsert-question', { groupId, normalizedQuestion, question, signalId: String(signal._id), workspaceId, platform: signal.sourcePlatform, sourceUrl, evidenceTitle: signal.title, evidenceSnippet: signal.snippet, observedAt: signal.lastCollectedAt ?? signal.lastSeenAt, brands: result.analysis.brands, painPoints: result.analysis.painPoints, purchaseIntent: result.analysis.purchaseIntent }, { jobId: `${job.id}-${groupId}`, attempts: 3, backoff: { type: 'exponential', delay: 1000 } });
        } catch (error) {
          warnRedisUnavailable(this.logger, 'question groups from this analysis were not queued', error);
          groupingSkipped = 1;
          break;
        }
      }
      return { analyzed: true, questions: result.analysis.questions.length, groupingSkipped, model: result.model, latencyMs: result.latencyMs };
    } catch (error) {
      const analysisError = error instanceof Error ? error.message : String(error);
      const analysisErrorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`Signal ${String(signal._id)} analysis failed: ${analysisError}`, analysisErrorStack);
      await this.signals.updateOne({ _id: signal._id, workerId: String(job.id) }, { $set: { processingStatus: ProcessingStatus.FAILED, analysisError, analysisErrorStack }, $unset: { workerId: 1, lockedAt: 1, leaseExpiresAt: 1 } });
      throw error;
    }
    });
  }
}

@Processor('question-grouping-queue', { concurrency: 4 })
export class QuestionGroupingProcessor extends WorkerHost {
  private readonly logger = new Logger(QuestionGroupingProcessor.name);
  constructor(@InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(QuestionOccurrence.name) private occurrences: Model<QuestionOccurrenceDocument>, private groq: GroqService) { super(); }
  async process(job: Job<{ groupId: string; normalizedQuestion: string; question: string; signalId: string; workspaceId?: string; platform: string; sourceUrl?: string; evidenceTitle?: string; evidenceSnippet?: string; observedAt?: Date; brands: string[]; painPoints: string[]; purchaseIntent: number }>) {
    const workspaceId = job.data.workspaceId ?? DEFAULT_WORKSPACE_ID;
    return WorkspaceContext.runWorkspace(workspaceId, async () => {
    const data = job.data;
    if (!isValidHairQuestion(data.question) || !isQuestionSupportedBySignal(data.question, `${data.evidenceTitle ?? ''} ${data.evidenceSnippet ?? ''}`) || !directSourceUrls(data.sourceUrl ? [data.sourceUrl] : []).length) {
      return { skipped: true, reason: 'question lacks matching direct source evidence' };
    }
    const recent = await this.groups.find().select('groupId canonicalQuestion normalizedQuestion').sort({ latestDate: -1 }).limit(1000).lean();
    const exact = recent.find((group) => normalizedQuestionForGrouping(group.canonicalQuestion) === data.normalizedQuestion);
    let groupId = exact?.groupId ?? data.groupId;
    if (!exact) {
      const questionTokens = new Set(data.normalizedQuestion.split(/\s+/).filter((token) => token.length >= 3));
      const candidates = recent.map((group) => {
        const tokens = new Set(normalizedQuestionForGrouping(group.canonicalQuestion).split(/\s+/).filter((token) => token.length >= 3));
        const intersection = [...questionTokens].filter((token) => tokens.has(token)).length;
        const score = intersection / Math.max(1, questionTokens.size + tokens.size - intersection);
        return { groupId: group.groupId, canonicalQuestion: group.canonicalQuestion, score };
      }).filter((candidate) => candidate.score >= 0.55 && isQuestionSupportedBySignal(data.question, candidate.canonicalQuestion)).sort((a, b) => b.score - a.score).slice(0, 5);
      try {
        const semanticMatch = await this.groq.matchQuestionGroup(data.question, candidates);
        if (semanticMatch) groupId = semanticMatch;
      } catch (error) {
        this.logger.warn(`Question grouping fallback failed: ${error instanceof Error ? error.message : String(error)}`);
      }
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
