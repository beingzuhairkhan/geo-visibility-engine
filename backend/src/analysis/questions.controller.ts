import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { QuestionGroup, QuestionGroupDocument } from '../questions/question.schema';
@Controller('questions') @UseGuards(JwtAuthGuard)
export class QuestionsController {
  constructor(@InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>) {}
  @Get() async list(@Query('page') page = '1', @Query('limit') limit = '25', @Query('q') q?: string, @Query('category') category?: string) {
    const safePage = Math.min(100000, Math.max(1, Math.floor(Number(page)) || 1)); const safeLimit = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 25)); const filter: Record<string, unknown> = {};
    if (q?.trim()) filter.canonicalQuestion = { $regex: q.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (category) filter.category = category;
    const [items, total] = await Promise.all([this.groups.find(filter).sort({ priorityScore: -1, latestDate: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(), this.groups.countDocuments(filter)]);
    return { items, total, page: safePage, limit: safeLimit, mentionMethod: 'unique source signals' };
  }
}
