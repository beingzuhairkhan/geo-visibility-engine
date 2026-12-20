import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CollectedSignal, CollectedSignalDocument } from '../collection/collected-signal.schema';
import { CollectionRun, CollectionRunDocument } from '../collection/collection.schema';
import { QuestionGroup, QuestionGroupDocument } from '../questions/question.schema';
import { VisibilityResult, VisibilityResultDocument } from '../visibility/visibility.schema';
import { ContentDraft, ContentDraftDocument } from '../content/content.schema';

@Controller('analytics') @UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(@InjectModel(CollectedSignal.name) private signals: Model<CollectedSignalDocument>, @InjectModel(CollectionRun.name) private runs: Model<CollectionRunDocument>, @InjectModel(QuestionGroup.name) private groups: Model<QuestionGroupDocument>, @InjectModel(VisibilityResult.name) private visibility: Model<VisibilityResultDocument>, @InjectModel(ContentDraft.name) private drafts: Model<ContentDraftDocument>) {}
  @Get('overview') async overview() {
    const week = new Date(Date.now() - 7 * 86400000);
    const [signals, newSignals, questionGroups, drafts, recentRuns, topQuestions, sourceDistribution, recentVisibility] = await Promise.all([
      this.signals.countDocuments(), this.signals.countDocuments({ firstSeenAt: { $gte: week } }), this.groups.countDocuments(), this.drafts.countDocuments({ status: { $in: ['DRAFT', 'IN_REVIEW'] } }),
      this.runs.find().sort({ startedAt: -1 }).limit(5).lean(), this.groups.find().sort({ priorityScore: -1, latestDate: -1 }).limit(10).lean(),
      this.signals.aggregate([{ $group: { _id: '$sourcePlatform', signals: { $sum: 1 } } }, { $sort: { signals: -1 } }]),
      this.visibility.find({ valid: true }).sort({ createdAt: -1 }).limit(250).select('brandsMentioned model modelProvider').lean(),
    ]);
    const totalAnswers = recentVisibility.length;
    const brandCounts: Record<string, number> = {};
    for (const row of recentVisibility) for (const brand of new Set(row.brandsMentioned ?? [])) brandCounts[brand] = (brandCounts[brand] ?? 0) + 1;
    return { signals, newSignalsThisWeek: newSignals, questionGroups, openContentDrafts: drafts, recentRuns, topQuestions, sourceDistribution, visibility: { validAnswers: totalAnswers, brandMentions: brandCounts, methodology: 'valid Groq-generated benchmark answers; latest 250 records' } };
  }
  @Get('questions') async questions() { return this.groups.find().sort({ priorityScore: -1 }).limit(100).lean(); }
  @Get('sources') async sources() { return this.signals.aggregate([{ $group: { _id: '$sourcePlatform', provider: { $first: '$provider' }, count: { $sum: 1 }, latest: { $max: '$lastSeenAt' } } }, { $sort: { count: -1 } }]); }
  @Get('competitors') async competitors() { return this.visibility.find({ valid: true }).sort({ createdAt: -1 }).limit(500).select('brandsMentioned model modelProvider createdAt').lean(); }
  @Get('visibility') async visibilityHistory() { return this.visibility.find({ valid: true }).sort({ createdAt: -1 }).limit(500).lean(); }
}
