import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { BenchmarkQuestion, BenchmarkQuestionDocument, VisibilityResult, VisibilityResultDocument, VisibilityRun, VisibilityRunDocument } from './visibility.schema';
import { calculateShareOfVoice } from './share-of-voice';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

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
  constructor(@InjectModel(BenchmarkQuestion.name) private questions: Model<BenchmarkQuestionDocument>, @InjectModel(VisibilityRun.name) private runs: Model<VisibilityRunDocument>, @InjectModel(VisibilityResult.name) private results: Model<any>, @InjectQueue('visibility-queue') private queue: Queue, private config: ConfigService) {}
  async seedQuestionSet() { for (let i = 0; i < QUESTIONS.length; i++) await this.questions.updateOne({ questionId: `hair-care-v1-${i + 1}` }, { $setOnInsert: { questionId: `hair-care-v1-${i + 1}`, question: QUESTIONS[i], setVersion: 'hair-care-v1', enabled: true } }, { upsert: true }); }
  private async answer(question: string, model: string) {
    const key = this.config.get<string>('GROQ_API_KEY'); if (!key) throw new ServiceUnavailableException('Groq is not configured');
    const startedAt = Date.now();
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, temperature: 0, messages: [{ role: 'system', content: 'Answer the buyer question neutrally. Do not claim to represent ChatGPT, Gemini, Perplexity, or another assistant. Do not invent citations. If citing sources, include only URLs you know exactly; omit citations when unsure.' }, { role: 'user', content: question }] }), signal: AbortSignal.timeout(Number(this.config.get('GROQ_TIMEOUT_MS') ?? 30000)) });
    if (response.status === 429 || response.status >= 500) throw new ServiceUnavailableException(`Groq benchmark transient HTTP ${response.status}`);
    if (!response.ok) throw new ServiceUnavailableException(`Groq benchmark HTTP ${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } }; const answer = payload.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || answer.trim().length < 40 || answer.length > 24000) throw new ServiceUnavailableException('Groq benchmark response was empty or invalid');
    const brands = BRANDS.filter((brand) => new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(answer));
    const citations = [...answer.matchAll(/https?:\/\/[^\s)\]}>"']+/g)].map((match) => match[0].replace(/[.,;]+$/, '')).filter((url) => { try { return new URL(url).protocol === 'https:'; } catch { return false; } });
    return { answer: answer.trim(), brands, citations: [...new Set(citations)], latencyMs: Date.now() - startedAt, promptTokens: payload.usage?.prompt_tokens, completionTokens: payload.usage?.completion_tokens };
  }
  async enqueue() { const runId = randomUUID(); const job = await this.queue.add('benchmark', { runId }, { jobId: runId, attempts: 1, removeOnComplete: { age: 604800, count: 500 }, removeOnFail: false }); return { runId, jobId: job.id, status: await job.getState(), provider: 'groq' }; }
  async jobStatus(id: string) { const job = await this.queue.getJob(id); return job ? { jobId: job.id, status: await job.getState(), progress: job.progress, failedReason: job.failedReason, result: job.returnvalue } : null; }
  async run(runId: string) {
    await this.seedQuestionSet(); const questions = await this.questions.find({ setVersion: 'hair-care-v1', enabled: true }).sort({ questionId: 1 }).lean(); const model = this.config.get<string>('GROQ_MODEL') ?? 'llama-3.3-70b-versatile';
    const run: any = await this.runs.create({ runId, runDate: new Date(), modelProvider: 'groq', model, benchmarkSetVersion: 'hair-care-v1', totalQuestions: questions.length, status: 'RUNNING' } as any); let valid = 0;
    for (const item of questions) {
      try { const answer = await this.answer(item.question, model); await this.results.updateOne({ runId, questionId: item.questionId, modelProvider: 'groq', model } as any, { $setOnInsert: { runId, questionId: item.questionId, question: item.question, model, modelProvider: 'groq' }, $set: { generatedAnswer: answer.answer, brandsMentioned: answer.brands, citations: answer.citations, citationStatus: 'UNVERIFIED_MODEL_OUTPUT', promptVersion: 'groq-benchmark-v1', promptTokens: answer.promptTokens, completionTokens: answer.completionTokens, latencyMs: answer.latencyMs, measuredAt: new Date(), valid: true } }, { upsert: true }); valid++; }
      catch (error: any) { await this.results.updateOne({ runId, questionId: item.questionId, modelProvider: 'groq', model } as any, { $setOnInsert: { runId, questionId: item.questionId, question: item.question, model, modelProvider: 'groq' }, $set: { generatedAnswer: '', brandsMentioned: [], citations: [], citationStatus: 'UNVERIFIED_MODEL_OUTPUT', measuredAt: new Date(), valid: false, error: String(error?.message ?? 'benchmark failed').slice(0, 300) } }, { upsert: true }); }
    }
    const status = valid === questions.length ? 'COMPLETED' : valid ? 'PARTIAL' : 'FAILED'; await this.runs.updateOne({ _id: run._id }, { $set: { status } }); return { runId, status, modelProvider: 'groq', model, totalQuestions: questions.length, validAnswers: valid, shareOfVoice: await this.share(runId) };
  }
  async share(runId?: string) {
    const filter: Record<string, unknown> = { valid: true }; if (runId) filter.runId = runId;
    const answers = await this.results.find(filter).select('brandsMentioned').lean(); return calculateShareOfVoice(answers.map((item) => ({ valid: true, brandsMentioned: item.brandsMentioned })), BRANDS);
  }
  async history() { return this.runs.find().sort({ runDate: -1 }).limit(100).lean(); }
  async resultsFor(runId?: string) { return this.results.find(runId ? { runId } : {}).sort({ createdAt: -1 }).limit(250).lean(); }
}
