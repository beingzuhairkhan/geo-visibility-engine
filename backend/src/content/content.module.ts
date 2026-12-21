import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { Product, ProductSchema } from '../catalog/catalog.schema';
import { CollectedSignal, CollectedSignalSchema } from '../collection/collected-signal.schema';
import { AnalysisModule } from '../analysis/analysis.module';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { ContentDraft, ContentDraftSchema, ContentOpportunity, ContentOpportunitySchema } from './content.schema';
import { QuestionGroup, QuestionGroupSchema, QuestionOccurrence, QuestionOccurrenceSchema } from '../questions/question.schema';
@Module({ imports: [AuthModule, AiModule, AnalysisModule, MongooseModule.forFeature([{ name: ContentDraft.name, schema: ContentDraftSchema }, { name: ContentOpportunity.name, schema: ContentOpportunitySchema }, { name: QuestionGroup.name, schema: QuestionGroupSchema }, { name: QuestionOccurrence.name, schema: QuestionOccurrenceSchema }, { name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: Product.name, schema: ProductSchema }])], controllers: [ContentController], providers: [ContentService], exports: [ContentService] })
export class ContentModule {}
