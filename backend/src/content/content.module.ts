import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Product, ProductSchema } from '../catalog/catalog.schema';
import { AnalysisModule } from '../analysis/analysis.module';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { ContentDraft, ContentDraftSchema, ContentOpportunity, ContentOpportunitySchema } from './content.schema';
import { QuestionGroup, QuestionGroupSchema } from '../questions/question.schema';
import { GroqService } from '../ai/groq.service';
@Module({ imports: [AuthModule, AnalysisModule, MongooseModule.forFeature([{ name: ContentDraft.name, schema: ContentDraftSchema }, { name: ContentOpportunity.name, schema: ContentOpportunitySchema }, { name: QuestionGroup.name, schema: QuestionGroupSchema }, { name: Product.name, schema: ProductSchema }])], controllers: [ContentController], providers: [ContentService, GroqService], exports: [ContentService] })
export class ContentModule {}
