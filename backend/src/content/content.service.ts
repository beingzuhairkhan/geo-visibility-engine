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
  async opportunities() {
    const [groups, products] = await Promise.all([this.groups.find({ isContentOpportunity: true, mentions: { $gt: 0 } }).sort({ priorityScore: -1, latestDate: -1 }).limit(100).lean(), this.products.find({ active: true, brandId: { $exists: true } }).select('name canonicalUrl category verifiedAt').lean()]);
    return groups.map((group) => ({ ...group, evidenceLimit: 'Search-result excerpts are signals, not medical evidence or platform-wide counts.', relevantVerifiedProducts: products.filter((product) => group.canonicalQuestion.toLowerCase().includes('hair') && /hair/i.test(product.category)).map((product) => ({ name: product.name, url: product.canonicalUrl, verifiedAt: product.verifiedAt })) }));
  }
  async update(id: string, input: { title?: string; contentMarkdown?: string; status?: string }) { const draft = await this.drafts.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }).lean(); if (!draft) throw new NotFoundException('Content draft not found'); return draft; }
}
