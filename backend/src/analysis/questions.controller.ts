import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ArrayMaxSize, IsArray, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { QuestionGroup, QuestionGroupDocument, QuestionGroupHistory, QuestionGroupHistoryDocument, QuestionOccurrence, QuestionOccurrenceDocument } from '../questions/question.schema';
import { createHash } from 'node:crypto';
import { isValidHairQuestion, normalizedQuestionForGrouping } from '../questions/question-quality';
class RenameQuestionDto { @IsString() @MinLength(8) @MaxLength(240) canonicalQuestion: string; }
class MergeQuestionDto { @IsString() targetGroupId: string; }
class SplitQuestionDto { @IsString() @MinLength(8) @MaxLength(240) canonicalQuestion: string; @IsArray() @ArrayMaxSize(5000) @IsString({ each: true }) signalIds: string[]; }
@Controller('questions') @UseGuards(JwtAuthGuard)
export class QuestionsController {
  constructor(@InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(QuestionOccurrence.name) private occurrences: Model<QuestionOccurrenceDocument>, @InjectModel(QuestionGroupHistory.name) private history: Model<QuestionGroupHistoryDocument>) {}
  @Get() async list(@Query('page') page = '1', @Query('limit') limit = '25', @Query('q') q?: string, @Query('category') category?: string) {
    const safePage = Math.min(100000, Math.max(1, Math.floor(Number(page)) || 1)); const safeLimit = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 25)); const filter: Record<string, unknown> = {};
    if (q?.trim()) filter.canonicalQuestion = { $regex: q.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (category) filter.category = category;
    const candidates = (await this.groups.find(filter).sort({ priorityScore: -1, latestDate: -1 }).limit(5000).lean())
      .filter((group) => isValidHairQuestion(group.canonicalQuestion));
    const clusters = new Map<string, typeof candidates>();
    for (const group of candidates) {
      const key = normalizedQuestionForGrouping(group.canonicalQuestion) || group.groupId;
      const members = clusters.get(key) ?? [];
      members.push(group);
      clusters.set(key, members);
    }
    const groupKeys = new Map<string, string>();
    for (const [key, members] of clusters) for (const member of members) groupKeys.set(member.groupId, key);
    const occurrences = await this.occurrences.find({ groupId: { $in: candidates.map((group) => group.groupId) } })
      .select('groupId signalId').lean();
    const signalsByCluster = new Map<string, Set<string>>();
    for (const occurrence of occurrences) {
      const key = groupKeys.get(occurrence.groupId);
      if (!key) continue;
      const signals = signalsByCluster.get(key) ?? new Set<string>();
      signals.add(occurrence.signalId);
      signalsByCluster.set(key, signals);
    }
    const merged = [...clusters.entries()].map(([key, members]) => {
      const group = members[0];
      const latestDate = members.reduce<Date | undefined>((latest, member) => {
        const date = member.latestDate;
        return date && (!latest || date > latest) ? date : latest;
      }, undefined);
      const mentions = signalsByCluster.get(key)?.size ?? 0;
      const sourcePlatforms = [...new Set(members.flatMap((member) => member.sourcePlatforms ?? []))];
      const ageDays = latestDate ? Math.max(0, (Date.now() - latestDate.getTime()) / 86400000) : 365;
      const priorityScore = Math.log1p(mentions) * 35
        + Math.min(sourcePlatforms.length, 5) * 4
        + Math.max(...members.map((member) => member.purchaseIntentScore ?? 0)) * 20
        + Math.exp(-ageDays / 30) * 25;
      return {
        ...group,
        mentions,
        latestDate,
        priorityScore,
        mergedGroupIds: members.map((member) => member.groupId),
        sourcePlatforms,
        exampleUrls: [...new Set(members.flatMap((member) => member.exampleUrls ?? []))],
        alternativeQuestions: [...new Set(members.flatMap((member) => [member.canonicalQuestion, ...(member.alternativeQuestions ?? [])]))],
      };
    }).sort((left, right) => right.priorityScore - left.priorityScore
      || (right.latestDate?.getTime() ?? 0) - (left.latestDate?.getTime() ?? 0));
    const start = (safePage - 1) * safeLimit;
    return { items: merged.slice(start, start + safeLimit), total: merged.length, page: safePage, limit: safeLimit, mentionMethod: 'unique source signals' };
  }
  @Get(':id') async get(@Param('id') id: string) { const group = await this.groups.findOne({ groupId: id }).lean(); if (!group) throw new NotFoundException('Question group not found'); return group; }
  @Patch(':id') @UseGuards(RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async rename(@Param('id') id: string, @Body() body: RenameQuestionDto, @Req() req: any) {
    const before = await this.groups.findOne({ groupId: id }); if (!before) throw new NotFoundException('Question group not found');
    const nextNormalized = body.canonicalQuestion.normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
    before.canonicalQuestion = body.canonicalQuestion.trim(); before.normalizedQuestion = nextNormalized; await before.save();
    await this.history.create({ groupId: id, action: 'RENAME', actorId: req.user.sub, details: { question: body.canonicalQuestion.trim() } }); return before;
  }
  @Post(':id/merge') @UseGuards(RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async merge(@Param('id') id: string, @Body() body: MergeQuestionDto, @Req() req: any) {
    if (id === body.targetGroupId) throw new NotFoundException('Source and target groups must differ');
    const [source, target] = await Promise.all([this.groups.findOne({ groupId: id }).lean(), this.groups.findOne({ groupId: body.targetGroupId }).lean()]);
    if (!source || !target) throw new NotFoundException('Question group not found');
    for await (const occurrence of this.occurrences.find({ groupId: id }).cursor()) await this.occurrences.updateOne({ groupId: target.groupId, signalId: occurrence.signalId }, { $setOnInsert: { groupId: target.groupId, signalId: occurrence.signalId } }, { upsert: true });
    await this.groups.updateOne({ groupId: target.groupId }, { $addToSet: { alternativeQuestions: { $each: [source.canonicalQuestion, ...source.alternativeQuestions] }, sourcePlatforms: { $each: source.sourcePlatforms }, exampleUrls: { $each: source.exampleUrls }, relatedBrands: { $each: source.relatedBrands }, painPoints: { $each: source.painPoints } }, $min: { firstSeenAt: source.firstSeenAt }, $max: { latestDate: source.latestDate } });
    await this.occurrences.deleteMany({ groupId: id }); await this.groups.deleteOne({ groupId: id });
    await this.groups.updateOne({ groupId: target.groupId }, { $set: { mentions: await this.occurrences.countDocuments({ groupId: target.groupId }) } });
    await this.history.create([{ groupId: id, action: 'MERGE', actorId: req.user.sub, details: { targetGroupId: target.groupId } }, { groupId: target.groupId, action: 'MERGE', actorId: req.user.sub, details: { sourceGroupId: id } }]); return { sourceGroupId: id, targetGroupId: target.groupId };
  }
  @Post(':id/split') @UseGuards(RolesGuard) @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN, UserRole.ANALYST) async split(@Param('id') id: string, @Body() body: SplitQuestionDto, @Req() req: any) {
    const source = await this.groups.findOne({ groupId: id }).lean(); if (!source) throw new NotFoundException('Question group not found');
    const signalIds = [...new Set(body.signalIds)]; const occurrences = await this.occurrences.find({ groupId: id, signalId: { $in: signalIds } }).limit(5000).lean();
    if (!occurrences.length) throw new NotFoundException('No matching signal occurrences to split');
    const normalizedQuestion = body.canonicalQuestion.normalize('NFKC').toLocaleLowerCase('en').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim(); const groupId = createHash('sha256').update(normalizedQuestion).digest('hex').slice(0, 24);
    if (groupId === id) throw new NotFoundException('Split question must have a different canonical question');
    await this.groups.updateOne({ groupId }, { $setOnInsert: { groupId, canonicalQuestion: body.canonicalQuestion.trim(), normalizedQuestion, category: source.category, intent: source.intent, firstSeenAt: source.firstSeenAt, isContentOpportunity: true }, $addToSet: { sourcePlatforms: { $each: source.sourcePlatforms }, exampleUrls: { $each: source.exampleUrls }, relatedBrands: { $each: source.relatedBrands }, painPoints: { $each: source.painPoints } } }, { upsert: true });
    for (const occurrence of occurrences) await this.occurrences.updateOne({ groupId, signalId: occurrence.signalId }, { $setOnInsert: { groupId, signalId: occurrence.signalId } }, { upsert: true });
    await this.occurrences.deleteMany({ groupId: id, signalId: { $in: occurrences.map((x) => x.signalId) } });
    const [sourceCount, newCount] = await Promise.all([this.occurrences.countDocuments({ groupId: id }), this.occurrences.countDocuments({ groupId })]);
    await Promise.all([this.groups.updateOne({ groupId: id }, { $set: { mentions: sourceCount } }), this.groups.updateOne({ groupId }, { $set: { mentions: newCount } })]);
    await this.history.create({ groupId: id, action: 'SPLIT', actorId: req.user.sub, details: { newGroupId: groupId, signalCount: occurrences.length } }); return { sourceGroupId: id, newGroupId: groupId, movedSignals: occurrences.length };
  }
}
