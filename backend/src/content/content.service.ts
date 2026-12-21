import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ContentDraft, ContentDraftDocument } from './content.schema';
import { QuestionGroup, QuestionGroupDocument, QuestionOccurrence, QuestionOccurrenceDocument } from '../questions/question.schema';
import { GroqService } from '../ai/groq.service';
import { Product, ProductDocument } from '../catalog/catalog.schema';
import { CollectedSignal, CollectedSignalDocument, ProcessingStatus } from '../collection/collected-signal.schema';
import { discussionSourceUrls, isQuestionSupportedBySignal, isValidHairQuestion, normalizedQuestionForGrouping } from '../questions/question-quality';
import { WorkspaceContext } from '../auth/workspace-scope';
@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  constructor(
    @InjectModel(ContentDraft.name) private drafts: Model<ContentDraftDocument>,
    @InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>,
    @InjectModel(QuestionOccurrence.name) private occurrences: Model<QuestionOccurrenceDocument>,
    @InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>,
    @InjectModel(Product.name) private products: Model<ProductDocument>,
    private groq: GroqService,
  ) {}

  async topEvidenceGroups(limit: number) {
    const candidates = await this.groups.find({ isContentOpportunity: true, mentions: { $gt: 0 } })
      .sort({ priorityScore: -1, latestDate: -1 })
      .limit(Math.max(100, limit * 10))
      .lean();
    const relevant = candidates.filter((group) => isValidHairQuestion(group.canonicalQuestion));
    if (!relevant.length) return [];
    const clusters = new Map<string, typeof relevant>();
    const tokenSet = (text: string) => new Set(normalizedQuestionForGrouping(text).split(/\s+/).filter(Boolean));
    const jaccard = (left: Set<string>, right: Set<string>) => {
      const intersection = [...left].filter((token) => right.has(token)).length;
      return intersection / Math.max(1, left.size + right.size - intersection);
    };
    for (const group of relevant) {
      const normalized = normalizedQuestionForGrouping(group.canonicalQuestion);
      let key = normalized || group.groupId;
      const tokens = tokenSet(group.canonicalQuestion);
      for (const [existingKey, members] of clusters) {
        const representative = members[0];
        if (jaccard(tokens, tokenSet(representative.canonicalQuestion)) >= 0.55) {
          key = existingKey;
          break;
        }
      }
      const members = clusters.get(key) ?? [];
      members.push(group);
      clusters.set(key, members);
    }
    const groupIds = relevant.map((group) => group.groupId);
    const occurrences = await this.occurrences.find({ groupId: { $in: groupIds } }).select('groupId signalId').lean();
    const signalIds = [...new Set(occurrences.map((item) => item.signalId))];
    const signals = await this.signals.find({ _id: { $in: signalIds }, processingStatus: ProcessingStatus.COMPLETED })
      .select('sourceUrl title snippet')
      .lean();
    const signalsById = new Map(signals.map((signal) => [String(signal._id), signal]));
    const occurrencesByGroup = new Map<string, string[]>();
    for (const occurrence of occurrences) {
      const ids = occurrencesByGroup.get(occurrence.groupId) ?? [];
      ids.push(occurrence.signalId);
      occurrencesByGroup.set(occurrence.groupId, ids);
    }

    const merged = [...clusters.values()].flatMap((members) => {
      const group = members[0];
      const signalIds = [...new Set(members.flatMap((member) => occurrencesByGroup.get(member.groupId) ?? []))];
      const uniqueSignalIds = [...new Set(signalIds)];
      const supportingSignals = uniqueSignalIds.flatMap((signalId) => {
        const signal = signalsById.get(signalId);
        if (!signal?.sourceUrl || !isQuestionSupportedBySignal(group.canonicalQuestion, `${signal.title ?? ''} ${signal.snippet ?? ''}`)) return [];
        return [signal.sourceUrl];
      });
      const supportingUrls = discussionSourceUrls(supportingSignals);
      if (!supportingUrls.length) return [];
      const uniqueSupportedSignalIds = uniqueSignalIds.filter((signalId) => {
        const signal = signalsById.get(signalId);
        return Boolean(signal?.sourceUrl && discussionSourceUrls([signal.sourceUrl]).length
          && isQuestionSupportedBySignal(group.canonicalQuestion, `${signal.title ?? ''} ${signal.snippet ?? ''}`));
      });
      const latestDate = members.reduce<Date | undefined>((latest, member) => {
        const date = member.latestDate;
        return date && (!latest || date > latest) ? date : latest;
      }, undefined);
      const mentions = uniqueSupportedSignalIds.length;
      const ageDays = latestDate ? Math.max(0, (Date.now() - latestDate.getTime()) / 86400000) : 365;
      const sourcePlatforms = [...new Set(members.flatMap((member) => member.sourcePlatforms ?? []))];
      const priorityScore = Math.log1p(mentions) * 35
        + Math.min(sourcePlatforms.length, 5) * 4
        + Math.max(...members.map((member) => member.purchaseIntentScore ?? 0)) * 20
        + Math.exp(-ageDays / 30) * 25;
      return [{
        ...group,
        groupId: group.groupId,
        mergedGroupIds: members.map((member) => member.groupId),
        mentions,
        latestDate,
        priorityScore,
        supportingUrls,
      }];
    });
    return merged.sort((left, right) => right.priorityScore - left.priorityScore
      || (right.latestDate?.getTime() ?? 0) - (left.latestDate?.getTime() ?? 0)).slice(0, limit);
  }

  async generate(input: { questionGroupId: string; title: string; format: 'article' | 'faq' | 'guide' }, userId: string, workspaceId: string) {
    const group = await this.groups.findOne({ $or: [{ groupId: input.questionGroupId }, ...(Types.ObjectId.isValid(input.questionGroupId) ? [{ _id: input.questionGroupId }] : [])] }).lean();
    if (!group) throw new NotFoundException('Question group not found');
    const evidence = (await this.topEvidenceGroups(100)).find((candidate) => candidate.groupId === group.groupId);
    if (!evidence) throw new BadRequestException('Question group has no matching direct source evidence');
    const output = await this.groq.generateDraft({ question: group.canonicalQuestion, painPoints: group.painPoints ?? [], supportingUrls: evidence.supportingUrls, title: input.title, format: input.format });
    return this.drafts.create({ workspaceId, questionGroupId: group.groupId, title: input.title, contentType: input.format, targetKeyword: group.canonicalQuestion, contentMarkdown: output.markdown, supportingSourceUrls: evidence.supportingUrls, mentionedBrands: group.relatedBrands, generatedBy: `${userId}:${output.provider}:${output.model}`, status: 'DRAFT' });
  }
  async list() { return this.drafts.find().sort({ createdAt: -1 }).limit(100).lean(); }
  async get(id: string) { const draft = await this.drafts.findById(id).lean(); if (!draft) throw new NotFoundException('Content draft not found'); return draft; }
  async ensureTopDrafts(limit = 3) {
    const groups = await this.topEvidenceGroups(limit);
    const groupIds = groups.map((group) => group.groupId);
    const existing = await this.drafts.find({
      questionGroupId: { $in: groupIds },
      status: { $in: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'] },
    }).select('questionGroupId status generatedBy').lean();
    const existingByGroup = new Map(existing.map((draft) => [draft.questionGroupId, draft]));
    const drafted = new Set(existing.filter((draft) => draft.status !== 'DRAFT' || draft.generatedBy?.includes('pilgrim-focus-v1')).map((draft) => draft.questionGroupId));
    const generated: string[] = [];
    const failures: Array<{ groupId: string; error: string }> = [];
    for (const group of groups) {
      if (drafted.has(group.groupId)) continue;
      const contentType: 'article' | 'faq' = group.intent === 'purchase' ? 'article' : 'faq';
      let output: { markdown: string; provider: string; model: string };
      try {
        output = await this.groq.generateDraft({
          question: group.canonicalQuestion,
          painPoints: group.painPoints ?? [],
          supportingUrls: group.supportingUrls,
          title: group.canonicalQuestion.slice(0, 180),
          format: contentType,
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.error(`Draft generation failed for group ${group.groupId}: ${detail}`);
        failures.push({ groupId: group.groupId, error: detail });
        output = {
          provider: 'evidence-outline',
          model: 'pilgrim-focus-v1',
          markdown: [
            `# ${group.canonicalQuestion}`,
            '',
            '> Pilgrim-focused editorial outline; not medical guidance.',
            '',
            '## Reader question',
            `The source-backed question is: "${group.canonicalQuestion}"`,
            '',
            '## Editorial goal',
            'Evaluate Pilgrim as a possible option for this specific question. Mention a product only after its current details have been verified; do not make effectiveness or medical claims.',
            '',
            '## Suggested outline',
            '- Restate the reader question without adding symptoms or outcomes.',
            '- Check whether a currently verified Pilgrim product fits the stated product category.',
            '- Include a recommendation only when verified product details support it; otherwise state that more product information is needed.',
            '',
            '## Supporting source discussions',
            ...group.supportingUrls.map((url) => `- [Source discussion](${url})`),
          ].join('\n'),
        };
      }
      const draftFields = {
        workspaceId: WorkspaceContext.currentWorkspaceId(),
        questionGroupId: group.groupId,
        title: group.canonicalQuestion.slice(0, 180),
        contentType,
        targetKeyword: group.canonicalQuestion,
        contentMarkdown: output.markdown,
        supportingSourceUrls: group.supportingUrls,
        mentionedBrands: group.relatedBrands ?? [],
        generatedBy: `scheduled:pilgrim-focus-v1:${output.provider}:${output.model}`,
        status: 'DRAFT',
      };
      const previousDraft = existingByGroup.get(group.groupId);
      if (previousDraft?.status === 'DRAFT') {
        await this.drafts.updateOne({ questionGroupId: group.groupId, status: 'DRAFT' }, { $set: draftFields });
      } else {
        await this.drafts.create(draftFields);
      }
      generated.push(group.groupId);
      drafted.add(group.groupId);
    }
    return { generated: generated.length, available: groups.filter((group) => drafted.has(group.groupId)).length, required: limit, groupIds, failures };
  }
  async opportunities() {
    const [groups, products] = await Promise.all([this.topEvidenceGroups(100), this.products.find({ active: true, brandId: { $exists: true } }).select('name canonicalUrl category verifiedAt').lean()]);
    return groups.map((group) => ({ ...group, evidenceLimit: 'Search-result excerpts are signals, not medical evidence or platform-wide counts.', relevantVerifiedProducts: products.filter((product) => group.canonicalQuestion.toLowerCase().includes('hair') && /hair/i.test(product.category)).map((product) => ({ name: product.name, url: product.canonicalUrl, verifiedAt: product.verifiedAt })) }));
  }
  async update(id: string, input: { title?: string; contentMarkdown?: string; status?: string }) { const draft = await this.drafts.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }).lean(); if (!draft) throw new NotFoundException('Content draft not found'); return draft; }
}
