import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CollectedSignal, CollectedSignalSchema } from '../collection/collected-signal.schema';
import { CollectionRun, CollectionRunSchema } from '../collection/collection.schema';
import { QuestionGroup, QuestionGroupSchema } from '../questions/question.schema';
import { VisibilityResult, VisibilityResultSchema } from '../visibility/visibility.schema';
import { ContentDraft, ContentDraftSchema } from '../content/content.schema';
import { AnalyticsController } from './analytics.controller';
@Module({ imports: [MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: CollectionRun.name, schema: CollectionRunSchema }, { name: QuestionGroup.name, schema: QuestionGroupSchema }, { name: VisibilityResult.name, schema: VisibilityResultSchema }, { name: ContentDraft.name, schema: ContentDraftSchema }])], controllers: [AnalyticsController], providers: [JwtAuthGuard] })
export class AnalyticsModule {}
