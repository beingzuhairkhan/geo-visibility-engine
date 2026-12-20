import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { QuestionGroup, QuestionGroupDocument } from '../questions/question.schema';
import { VisibilityResult, VisibilityResultDocument, VisibilityRun, VisibilityRunDocument } from '../visibility/visibility.schema';
import { ContentDraft, ContentDraftDocument } from '../content/content.schema';
import { WorkspaceContext } from '../auth/workspace-scope';
const BRANDS = ['Pilgrim', 'Minimalist', 'Mamaearth', 'The Derma Co', 'Plum', 'WOW Skin Science'];
export const csvCell = (value: unknown) => { const string = value === undefined || value === null ? '' : String(value); return /[",\r\n]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string; };
export const serializeCsv = (header: string[], rows: unknown[][]) => [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
@Injectable()
export class ExportsService {
  private readonly outputRoot = resolve(__dirname, '../../..', 'output');
  constructor(@InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(VisibilityRun.name) private runs: Model<VisibilityRunDocument>, @InjectModel(VisibilityResult.name) private results: Model<VisibilityResultDocument>, @InjectModel(ContentDraft.name) private drafts: Model<ContentDraftDocument>) {}
  private outputDir() { return join(this.outputRoot, WorkspaceContext.currentWorkspaceId()); }
  private async atomicWrite(path: string, content: string) { await mkdir(join(path, '..'), { recursive: true }); const temp = `${path}.${randomUUID()}.tmp`; await writeFile(temp, content, { encoding: 'utf8', flag: 'wx' }); await rename(temp, path); }
  async questionsCsv() {
    const groups = await this.groups.find().sort({ priorityScore: -1, mentions: -1 }).limit(30).lean();
    const text = serializeCsv(['group_id', 'question', 'mentions', 'latest_date', 'example_urls'], groups.map((g) => [g.groupId, g.canonicalQuestion, g.mentions, g.latestDate?.toISOString() ?? '', (g.exampleUrls ?? []).join(' ')]));
    const path = join(this.outputDir(), 'questions.csv'); await this.atomicWrite(path, text); return path;
  }
  async shareOfVoiceCsv() {
    const runs = await this.runs.find({ status: { $in: ['COMPLETED', 'PARTIAL'] } }).sort({ runDate: 1 }).lean(); const rows: unknown[][] = [];
    for (const run of runs) {
      const answers = await this.results.find({ runId: run.runId, valid: true }).select('brandsMentioned').lean();
      for (const brand of BRANDS) { const needle = brand.toLocaleLowerCase('en'); const count = answers.filter((answer) => new Set(answer.brandsMentioned.map((b) => b.toLocaleLowerCase('en'))).has(needle)).length; rows.push([run.runDate.toISOString().slice(0, 10), `${run.modelProvider}:${run.model}`, brand, count, answers.length]); }
    }
    const path = join(this.outputDir(), 'share_of_voice.csv'); await this.atomicWrite(path, serializeCsv(['run_date', 'model', 'brand', 'answers_mentioning', 'total_questions'], rows)); return path;
  }
  async contentFiles() {
    const dir = join(this.outputDir(), 'content'); await mkdir(dir, { recursive: true }); const drafts = await this.drafts.find({ status: { $in: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'] } }).sort({ createdAt: -1 }).limit(3).lean(); const files: string[] = [];
    for (let index = 0; index < drafts.length; index++) { const draft = drafts[index]; const path = join(dir, `${index + 1}-${draft._id}.md`); await this.atomicWrite(path, `# ${draft.title}\n\n> Status: ${draft.status}; type: ${draft.contentType}; group: ${draft.questionGroupId}\n\n${draft.contentMarkdown}\n\n## Supporting sources\n${draft.supportingSourceUrls.map((url) => `- ${url}`).join('\n')}\n`); files.push(path); }
    return { files, available: files.length, required: 3 };
  }
}
