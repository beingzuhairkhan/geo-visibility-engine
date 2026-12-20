import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ContentDraft, ContentDraftDocument } from './content.schema';
import { QuestionGroup, QuestionGroupDocument } from '../questions/question.schema';
import { GroqService } from '../ai/groq.service';
import { Product, ProductDocument } from '../catalog/catalog.schema';
@Injectable()
export class ContentService {
  constructor(@InjectModel(ContentDraft.name) private drafts: Model<ContentDraftDocument>, @InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(Product.name) private products: Model<ProductDocument>, private groq: GroqService) {}
  async generate(input: { questionGroupId: string; title: string; format: 'article' | 'faq' | 'guide' }, userId: string) {
    const group = await this.groups.findOne({ $or: [{ groupId: input.questionGroupId }, ...(Types.ObjectId.isValid(input.questionGroupId) ? [{ _id: input.questionGroupId }] : [])] }).lean();
    if (!group) throw new NotFoundException('Question group not found');
    const output = await this.groq.generateDraft({ question: group.canonicalQuestion, painPoints: group.painPoints, supportingUrls: group.exampleUrls, title: input.title, format: input.format });
    return this.drafts.create({ questionGroupId: group.groupId, title: input.title, contentType: input.format, targetKeyword: group.canonicalQuestion, contentMarkdown: output.markdown, supportingSourceUrls: group.exampleUrls, mentionedBrands: group.relatedBrands, generatedBy: `${userId}:${output.model}`, status: 'DRAFT' });
  }
  async list() { return this.drafts.find().sort({ createdAt: -1 }).limit(100).lean(); }
  async get(id: string) { const draft = await this.drafts.findById(id).lean(); if (!draft) throw new NotFoundException('Content draft not found'); return draft; }
  async ensureTopDrafts(limit = 3) {
    const groups = await this.groups.find({
      isContentOpportunity: true,
      mentions: { $gt: 0 },
      exampleUrls: { $exists: true, $ne: [] },
    })
      .sort({ priorityScore: -1, latestDate: -1 })
      .limit(limit)
      .lean();
    const groupIds = groups.map((group) => group.groupId);
    const existing = await this.drafts.find({
      questionGroupId: { $in: groupIds },
      status: { $in: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'] },
    }).select('questionGroupId').lean();
    const drafted = new Set(existing.map((draft) => draft.questionGroupId));
    const generated: string[] = [];
    for (const group of groups) {
      if (drafted.has(group.groupId)) continue;
      const contentType: 'article' | 'faq' = group.intent === 'purchase' ? 'article' : 'faq';
      const output = await this.groq.generateDraft({
        question: group.canonicalQuestion,
        painPoints: group.painPoints,
        supportingUrls: group.exampleUrls,
        title: group.canonicalQuestion.slice(0, 180),
        format: contentType,
      });
      await this.drafts.create({
        questionGroupId: group.groupId,
        title: group.canonicalQuestion.slice(0, 180),
        contentType,
        targetKeyword: group.canonicalQuestion,
        contentMarkdown: output.markdown,
        supportingSourceUrls: group.exampleUrls,
        mentionedBrands: group.relatedBrands,
        generatedBy: `scheduled:${output.model}`,
        status: 'DRAFT',
      });
      generated.push(group.groupId);
      drafted.add(group.groupId);
    }
    return { generated: generated.length, available: groups.filter((group) => drafted.has(group.groupId)).length, required: limit };
  }
  async opportunities() {
    const [groups, products] = await Promise.all([this.groups.find({ isContentOpportunity: true, mentions: { $gt: 0 } }).sort({ priorityScore: -1, latestDate: -1 }).limit(100).lean(), this.products.find({ active: true, brandId: { $exists: true } }).select('name canonicalUrl category verifiedAt').lean()]);
    return groups.map((group) => ({ ...group, evidenceLimit: 'Search-result excerpts are signals, not medical evidence or platform-wide counts.', relevantVerifiedProducts: products.filter((product) => group.canonicalQuestion.toLowerCase().includes('hair') && /hair/i.test(product.category)).map((product) => ({ name: product.name, url: product.canonicalUrl, verifiedAt: product.verifiedAt })) }));
  }
  async update(id: string, input: { title?: string; contentMarkdown?: string; status?: string }) { const draft = await this.drafts.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }).lean(); if (!draft) throw new NotFoundException('Content draft not found'); return draft; }
}
