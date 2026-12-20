import { Inject, Injectable } from '@nestjs/common';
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
  constructor(@InjectModel(BenchmarkQuestion.name) private questions: Model<BenchmarkQuestionDocument>, @InjectModel(VisibilityRun.name) private runs: Model<VisibilityRunDocument>, @InjectModel(VisibilityResult.name) private results: Model<any>, @InjectQueue('visibility-queue') private queue: Queue, private config: ConfigService, @Inject(VISIBILITY_ANSWER_PROVIDER) private readonly provider: VisibilityAnswerProvider) {}
  async seedQuestionSet() { for (let i = 0; i < QUESTIONS.length; i++) await this.questions.updateOne({ questionId: `hair-care-v1-${i + 1}` }, { $setOnInsert: { questionId: `hair-care-v1-${i + 1}`, question: QUESTIONS[i], setVersion: 'hair-care-v1', enabled: true } }, { upsert: true }); }
  async enqueue(runId: string = randomUUID()) {
    const workspaceId = WorkspaceContext.currentWorkspaceId();
    const jobId = `${workspaceId}-${runId}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) return { runId, jobId: existing.id, status: await existing.getState(), provider: this.provider.providerName, alreadyQueued: true };
    const job = await this.queue.add('benchmark', { runId, workspaceId }, { jobId, attempts: 1, removeOnComplete: { age: 604800, count: 500 }, removeOnFail: false });
    return { runId, jobId: job.id, status: await job.getState(), provider: this.provider.providerName };
  }
  async jobStatus(id: string) { const job = await this.queue.getJob(id); const scope = WorkspaceContext.filter(); if (!job || (scope && String(job.data.workspaceId ?? DEFAULT_WORKSPACE_ID) !== String(scope.workspaceId))) return null; return { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason, result: job.returnvalue } }
  async run(runId: string) {
    await this.seedQuestionSet(); const questions = await this.questions.find({ setVersion: 'hair-care-v1', enabled: true }).sort({ questionId: 1 }).lean(); const model = this.config.get<string>('GROQ_MODEL') ?? 'llama-3.3-70b-versatile';
    const run: any = await this.runs.create({ runId, runDate: new Date(), modelProvider: 'groq', model, benchmarkSetVersion: 'hair-care-v1', totalQuestions: questions.length, status: 'RUNNING' } as any); let valid = 0;
    for (const item of questions) {
      try {
        const answer = await this.provider.answer(item.question, model);
        const citationVerifications = await Promise.all(answer.citations.map(verifyCitation));
        const citationStatus = citationVerifications.length > 0 && citationVerifications.every((item) => item.status === 'VERIFIED') ? 'VERIFIED' : 'UNVERIFIED_MODEL_OUTPUT';
        await this.results.updateOne({ runId, questionId: item.questionId, modelProvider: this.provider.providerName, model } as any, { $setOnInsert: { runId, questionId: item.questionId, question: item.question, model, modelProvider: this.provider.providerName }, $set: { generatedAnswer: answer.answer, brandsMentioned: answer.brands, citations: answer.citations, citationStatus, citationVerifications, promptVersion: 'groq-benchmark-v1', promptTokens: answer.promptTokens, completionTokens: answer.completionTokens, latencyMs: answer.latencyMs, measuredAt: new Date(), valid: true } }, { upsert: true });
        valid++;
      }
      catch (error: any) { await this.results.updateOne({ runId, questionId: item.questionId, modelProvider: this.provider.providerName, model } as any, { $setOnInsert: { runId, questionId: item.questionId, question: item.question, model, modelProvider: this.provider.providerName }, $set: { generatedAnswer: '', brandsMentioned: [], citations: [], citationStatus: 'UNVERIFIED_MODEL_OUTPUT', citationVerifications: [], measuredAt: new Date(), valid: false, error: String(error?.message ?? 'benchmark failed').slice(0, 300) } }, { upsert: true }); }
    }
    const status = valid === questions.length ? 'COMPLETED' : valid ? 'PARTIAL' : 'FAILED'; await this.runs.updateOne({ _id: run._id }, { $set: { status } }); return { runId, status, modelProvider: this.provider.providerName, model, totalQuestions: questions.length, validAnswers: valid, shareOfVoice: await this.share(runId) };
  }
  async share(runId?: string) {
    const filter: Record<string, unknown> = { valid: true }; if (runId) filter.runId = runId;
    const answers = await this.results.find(filter).select('brandsMentioned').lean(); return calculateShareOfVoice(answers.map((item) => ({ valid: true, brandsMentioned: item.brandsMentioned })), BRANDS);
  }
  async history() { return this.runs.find().sort({ runDate: -1 }).limit(100).lean(); }
  async resultsFor(runId?: string) { return this.results.find(runId ? { runId } : {}).sort({ createdAt: -1 }).limit(250).lean(); }
}
