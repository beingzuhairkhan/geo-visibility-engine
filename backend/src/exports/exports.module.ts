import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { QuestionGroup, QuestionGroupSchema } from '../questions/question.schema';
import { VisibilityResult, VisibilityResultSchema, VisibilityRun, VisibilityRunSchema } from '../visibility/visibility.schema';
import { ContentDraft, ContentDraftSchema } from '../content/content.schema';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';
@Module({ imports: [AuthModule, MongooseModule.forFeature([{ name: QuestionGroup.name, schema: QuestionGroupSchema }, { name: VisibilityRun.name, schema: VisibilityRunSchema }, { name: VisibilityResult.name, schema: VisibilityResultSchema }, { name: ContentDraft.name, schema: ContentDraftSchema }])], controllers: [ExportsController], providers: [ExportsService] })
export class ExportsModule {}
