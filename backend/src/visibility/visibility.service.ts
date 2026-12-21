import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { BenchmarkQuestion, BenchmarkQuestionDocument, VisibilityResult, VisibilityResultDocument, VisibilityRun, VisibilityRunDocument } from './visibility.schema';
import { calculateShareOfVoice } from './share-of-voice';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { verifyCitation } from './citation-verifier';
import { VISIBILITY_ANSWER_PROVIDER, VisibilityAnswerProvider } from './visibility.provider';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
import { LlmProvider } from '../ai/llm-fallback.service';
import { Types } from 'mongoose';

const BRANDS = ['Pilgrim', 'Minimalist', 'Mamaearth', 'The Derma Co', 'Plum', 'WOW Skin Science'];
const QUESTIONS = [
  'Which shampoo is best for hair fall in India?',
  'What ingredients should I look for in a hair growth serum?',
  'How should I compare hair serums for thinning hair?',
  'What should I consider when choosing rosemary oil for hair care?',
  'How can I choose hair care products for an oily scalp?',
];
@Injectable()
export class VisibilityService {
  private readonly logger = new Logger(VisibilityService.name);
  constructor(@InjectModel(BenchmarkQuestion.name) private questions: Model<BenchmarkQuestionDocument>, @InjectModel(VisibilityRun.name) private runs: Model<VisibilityRunDocument>, @InjectModel(VisibilityResult.name) private results: Model<any>, @InjectQueue('visibility-queue') private queue: Queue, private config: ConfigService, @Inject(VISIBILITY_ANSWER_PROVIDER) private readonly provider: VisibilityAnswerProvider) {}
  async seedQuestionSet() { for (let i = 0; i < QUESTIONS.length; i++) await this.questions.updateOne({ questionId: `hair-care-v1-${i + 1}` }, { $setOnInsert: { questionId: `hair-care-v1-${i + 1}`, question: QUESTIONS[i], setVersion: 'hair-care-v1', enabled: true } }, { upsert: true }); }
  async enqueue(runId: string = randomUUID()) {
    const workspaceId = WorkspaceContext.currentWorkspaceId();
    const existingRun = await this.runs.findOne({ runId, workspaceId }).lean();
    if (existingRun && ['COMPLETED', 'PARTIAL', 'FAILED'].includes(existingRun.status)) {
      return { runId, jobId: `${workspaceId}-${runId}`, status: 'completed', provider: 'groq+sarvam', alreadyProcessed: true };
    }
    const jobId = `${workspaceId}-${runId}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) return { runId, jobId: existing.id, status: await existing.getState(), provider: 'groq+sarvam', alreadyQueued: true };
    const job = await this.queue.add('benchmark', { runId, workspaceId }, { jobId, attempts: 3, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: { age: 604800, count: 500 }, removeOnFail: false });
    return { runId, jobId: job.id, status: await job.getState(), provider: 'groq+sarvam' };
  }
  async jobStatus(id: string) { const job = await this.queue.getJob(id); const scope = WorkspaceContext.filter(); if (!job || (scope && String(job.data.workspaceId ?? DEFAULT_WORKSPACE_ID) !== String(scope.workspaceId))) return null; return { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason, result: job.returnvalue } }
  async run(runId: string) {
    await this.seedQuestionSet();
    const questions = await this.questions.find({ setVersion: 'hair-care-v1', enabled: true }).sort({ questionId: 1 }).lean();
    await this.runs.updateMany({ status: 'RUNNING', runDate: { $lt: new Date(Date.now() - 30 * 60 * 1000) } }, { $set: { status: 'FAILED' } });
    const existing = await this.runs.findOne({ runId }).lean();
    if (existing && ['COMPLETED', 'PARTIAL', 'FAILED'].includes(existing.status)) {
      return { runId, status: existing.status, modelProvider: existing.modelProvider, model: existing.model, totalQuestions: existing.totalQuestions, validAnswers: await this.results.countDocuments({ runId, valid: true }), shareOfVoice: await this.share(runId), alreadyProcessed: true };
    }
    if (existing?.status === 'RUNNING') return { runId, status: 'RUNNING', alreadyProcessing: true };
    const models: Record<LlmProvider, string> = {
      groq: this.config.get<string>('GROQ_MODEL') ?? 'llama-3.3-70b-versatile',
      sarvam: this.config.get<string>('SARVAM_MODEL') ?? 'sarvam-105b',
    };
    const run: any = await this.runs.create({
      runId,
      workspaceId: new Types.ObjectId(WorkspaceContext.currentWorkspaceId()),
      runDate: new Date(),
      modelProvider: 'multi',
      model: `${models.groq},${models.sarvam}`,
      benchmarkSetVersion: 'hair-care-v1',
      totalQuestions: questions.length * 2,
      status: 'RUNNING',
    } as any);
    let valid = 0;
    const validByProvider: Record<LlmProvider, number> = { groq: 0, sarvam: 0 };

    for (const item of questions) {
      let groqAnswer: Awaited<ReturnType<VisibilityAnswerProvider['answer']>> | undefined;
      let sarvamAnswer: Awaited<ReturnType<VisibilityAnswerProvider['answer']>> | undefined;
      let groqError: string | undefined;
      let sarvamError: string | undefined;

      try {
        groqAnswer = await this.provider.answer(item.question, ['groq']);
      } catch (error) {
        groqError = error instanceof Error ? error.message : String(error);
        this.logger.error(`Groq visibility answer failed for ${item.questionId} (${models.groq}): ${groqError}`);
      }

      try {
        sarvamAnswer = await this.provider.answer(item.question, ['sarvam']);
      } catch (error) {
        sarvamError = error instanceof Error ? error.message : String(error);
        this.logger.error(`Sarvam visibility answer failed for ${item.questionId} (${models.sarvam}): ${sarvamError}`);
      }

      if (!groqAnswer && sarvamAnswer) {
        this.logger.warn(`Groq failed for ${item.questionId}; Sarvam completed the same question as fallback`);
      } else if (groqAnswer && !sarvamAnswer) {
        this.logger.warn(`Sarvam failed for ${item.questionId}; retrying the same question with Groq fallback`);
        try {
          groqAnswer = await this.provider.answer(item.question, ['groq']);
          groqError = undefined;
        } catch (error) {
          groqError = `${groqError ?? ''}; fallback retry failed: ${error instanceof Error ? error.message : String(error)}`.trim();
          this.logger.error(`Groq fallback retry failed for ${item.questionId} (${models.groq}): ${groqError}`);
        }
      }

      for (const [provider, answer, error] of [
        ['groq', groqAnswer, groqError],
        ['sarvam', sarvamAnswer, sarvamError],
      ] as const) {
        const model = answer?.model ?? models[provider];
        const filter = { runId, questionId: item.questionId, modelProvider: provider, model };
        let citationVerifications: Awaited<ReturnType<typeof verifyCitation>>[] = [];
        if (answer) citationVerifications = await Promise.all(answer.citations.map(verifyCitation));
        const citationStatus = citationVerifications.length > 0 && citationVerifications.every((verification) => verification.status === 'VERIFIED')
          ? 'VERIFIED'
          : 'UNVERIFIED_MODEL_OUTPUT';
        await this.results.updateOne(filter as any, {
          $setOnInsert: { runId, questionId: item.questionId, question: item.question, model, modelProvider: provider },
          $set: {
            generatedAnswer: answer?.answer ?? '',
            brandsMentioned: answer?.brands ?? [],
            citations: answer?.citations ?? [],
            citationStatus,
            citationVerifications,
            promptVersion: 'dual-provider-v1',
            promptTokens: answer?.promptTokens,
            completionTokens: answer?.completionTokens,
            latencyMs: answer?.latencyMs,
            measuredAt: new Date(),
            valid: Boolean(answer),
            ...(answer ? {} : { error: (error ?? 'provider did not return an answer').slice(0, 500) }),
          },
          ...(answer ? { $unset: { error: 1 } } : {}),
        }, { upsert: true });
        if (answer) {
          valid++;
          validByProvider[provider]++;
        }
      }
    }

    const total = questions.length * 2;
    const status = valid === total ? 'COMPLETED' : valid ? 'PARTIAL' : 'FAILED';
    await this.runs.updateOne({ _id: run._id }, { $set: { status } });
    return { runId, status, modelProvider: 'multi', model: run.model, totalQuestions: total, validAnswers: valid, validByProvider, shareOfVoice: await this.share(runId) };
  }
  async share(runId?: string) {
    const filter: Record<string, unknown> = { valid: true }; if (runId) filter.runId = runId;
    const answers = await this.results.find(filter).select('brandsMentioned').lean(); return calculateShareOfVoice(answers.map((item) => ({ valid: true, brandsMentioned: item.brandsMentioned })), BRANDS);
  }
  async history() { return this.runs.find().sort({ runDate: -1 }).limit(100).lean(); }
  async resultsFor(runId?: string) { return this.results.find(runId ? { runId } : {}).sort({ createdAt: -1 }).limit(250).lean(); }
}
