import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { mkdir, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { VisibilityResult, VisibilityResultDocument, VisibilityRun, VisibilityRunDocument } from '../visibility/visibility.schema';
import { ContentDraft, ContentDraftDocument } from '../content/content.schema';
import { ContentService } from '../content/content.service';
import { DEFAULT_WORKSPACE_ID, WorkspaceContext } from '../auth/workspace-scope';
const BRANDS = ['Pilgrim', 'Minimalist', 'Mamaearth', 'The Derma Co', 'Plum', 'WOW Skin Science'];
export function normalizeBrandMention(value: string) {
  const normalized = value.normalize('NFKC').toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, ' ').trim();
  const aliases: Record<string, string[]> = {
    pilgrim: ['pilgrim'],
    minimalist: ['minimalist', 'minimalist skincare', 'minimalist science'],
    mamaearth: ['mamaearth'],
    'the derma co': ['the derma co', 'derma co', 'dermaco', 'the dermaco', 'thedermaco'],
    plum: ['plum', 'plum goodness'],
    'wow skin science': ['wow skin science', 'wow skincare', 'wow skin', 'wow'],
  };
  for (const [brand, names] of Object.entries(aliases)) {
    if (names.some((name) => normalized === name.replace(/[^a-z0-9]+/g, ' ').trim())) return brand;
  }
  return normalized;
}
export const csvCell = (value: unknown) => { const string = value === undefined || value === null ? '' : String(value); return /[",\r\n]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string; };
export const serializeCsv = (header: string[], rows: unknown[][]) => [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
export const deduplicateShareOfVoiceRows = (rows: unknown[][]) => {
  const latest = new Map<string, unknown[]>();
  for (const row of rows) {
    const key = `${String(row[0] ?? '')}:${String(row[1] ?? '')}:${String(row[2] ?? '')}`;
    latest.set(key, row);
  }
  return [...latest.values()];
};
@Injectable()
export class ExportsService {
  private readonly logger = new Logger(ExportsService.name);
  private readonly outputRoot = resolve(__dirname, '../../..', 'output');
  constructor(@InjectModel(VisibilityRun.name) private runs: Model<VisibilityRunDocument>, @InjectModel(VisibilityResult.name) private results: Model<VisibilityResultDocument>, @InjectModel(ContentDraft.name) private drafts: Model<ContentDraftDocument>, private content: ContentService) {}
  private outputDir() {
    const workspaceId = WorkspaceContext.currentWorkspaceId();
    return workspaceId === DEFAULT_WORKSPACE_ID ? this.outputRoot : join(this.outputRoot, workspaceId);
  }
  private async atomicWrite(path: string, content: string) { await mkdir(join(path, '..'), { recursive: true }); const temp = `${path}.${randomUUID()}.tmp`; await writeFile(temp, content, { encoding: 'utf8', flag: 'wx' }); await rename(temp, path); }
  async questionsCsv() {
    const groups = await this.content.topEvidenceGroups(30);
    if (groups.length < 30) this.logger.warn(`Questions export contains ${groups.length}/30 valid source-backed groups; no placeholder rows were added`);
    const rows = groups.map((group) => [group.groupId, group.canonicalQuestion, group.mentions, group.latestDate?.toISOString() ?? '', group.supportingUrls.join(' ')]);
    const text = serializeCsv(['group_id', 'question', 'mentions', 'latest_date', 'example_urls'], rows);
    const path = join(this.outputDir(), 'questions.csv'); await this.atomicWrite(path, text); return path;
  }
  async shareOfVoiceCsv() {
    const runs = await this.runs.find({ status: 'COMPLETED' }).sort({ runDate: -1 }).lean();
    const rows: unknown[][] = [];
    const latestByDateModel = new Map<string, typeof runs[number]>();
    for (const run of runs) {
      const runDate = run.runDate.toISOString().slice(0, 10);
      const existing = latestByDateModel.get(runDate);
      if (!existing || run.runDate > existing.runDate) latestByDateModel.set(runDate, run);
    }
    const emitted = new Set<string>();
    const sourceRows: unknown[][] = [];
    for (const run of latestByDateModel.values()) {
      const results = await this.results.find({ runId: run.runId }).select('modelProvider model brandsMentioned valid').lean();
      const providers = new Map<string, { model: string; provider: string; answers: typeof results }>();
      for (const result of results) {
        const key = `${result.modelProvider}:${result.model}`;
        const provider = providers.get(key) ?? { model: key, provider: result.modelProvider, answers: [] };
        provider.answers.push(result);
        providers.set(key, provider);
      }
      for (const provider of providers.values()) {
        const runDate = run.runDate.toISOString().slice(0, 10);
        const modelKey = `${runDate}:${provider.model}`;
        if (emitted.has(modelKey)) continue;
        emitted.add(modelKey);
        const validAnswers = provider.answers.filter((answer) => answer.valid);
        if (validAnswers.length < provider.answers.length) {
          this.logger.warn(`${provider.model}: ${validAnswers.length}/${provider.answers.length} benchmark answers were valid for ${runDate}`);
        }
        for (const brand of BRANDS) {
          const needle = normalizeBrandMention(brand);
          const count = validAnswers.filter((answer) => new Set(answer.brandsMentioned.map(normalizeBrandMention)).has(needle)).length;
          rows.push([runDate, provider.model, brand, count, validAnswers.length]);
        }
        const resultRows = await this.results.find({ runId: run.runId, modelProvider: provider.provider }).select('citations').lean();
        for (const result of resultRows) {
          for (const citation of [...new Set((result as any).citations ?? [])]) sourceRows.push([runDate, provider.model, citation]);
        }
      }
    }
    const path = join(this.outputDir(), 'share_of_voice.csv');
    await this.atomicWrite(path, serializeCsv(['run_date', 'model', 'brand', 'answers_mentioning', 'total_questions'], deduplicateShareOfVoiceRows(rows)));
    const sourcePath = join(this.outputDir(), 'share_of_voice_sources.csv');
    await this.atomicWrite(sourcePath, serializeCsv(['run_date', 'model', 'citation_url'], sourceRows));
    return path;
  }
  async contentFiles() {
    await this.content.ensureTopDrafts(3);
    const groups = await this.content.topEvidenceGroups(3);
    const groupIds = groups.map((group) => group.groupId);
    const drafts = await this.drafts.find({
      questionGroupId: { $in: groupIds },
      status: { $in: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'] },
    }).sort({ createdAt: -1 }).lean();
    const bestDrafts = groupIds.map((groupId) => drafts.find((draft) => draft.questionGroupId === groupId)).filter((draft): draft is NonNullable<typeof draft> => Boolean(draft));
    const dir = join(this.outputDir(), 'content'); await mkdir(dir, { recursive: true }); const files: string[] = [];
    for (let index = 0; index < bestDrafts.length; index++) { const draft = bestDrafts[index]; const path = join(dir, `${index + 1}-${draft._id}.md`); await this.atomicWrite(path, `# ${draft.title}\n\n> Status: ${draft.status}; type: ${draft.contentType}; group: ${draft.questionGroupId}\n\n${draft.contentMarkdown}\n\n## Supporting sources\n${draft.supportingSourceUrls.map((url) => `- ${url}`).join('\n')}\n`); files.push(path); }
    const keep = new Set(files.map((path) => path.split(/[\\/]/).pop()));
    const existingFiles = await readdir(dir, { withFileTypes: true });
    for (const entry of existingFiles) {
      if (entry.isFile() && entry.name.endsWith('.md') && !keep.has(entry.name)) {
        await unlink(join(dir, entry.name));
      }
    }
    if (files.length < 3) this.logger.warn(`Content export contains ${files.length}/3 source-backed drafts`);
    return { files, available: files.length, required: 3 };
  }
}
