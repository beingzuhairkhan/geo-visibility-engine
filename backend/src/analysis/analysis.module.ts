import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { CollectedSignal, CollectedSignalSchema } from '../collection/collected-signal.schema';
import { QuestionGroup, QuestionGroupHistory, QuestionGroupHistorySchema, QuestionGroupSchema, QuestionOccurrence, QuestionOccurrenceSchema } from '../questions/question.schema';
import { GroqService } from '../ai/groq.service';
import { AnalysisProcessor, QuestionGroupingProcessor } from './analysis.processor';
import { AnalysisRecoveryScheduler } from './analysis-recovery.scheduler';
import { AnalysisRecoveryController } from './analysis-recovery.controller';
import { AnalysisScheduler } from './analysis.scheduler';
import { QuestionsController } from './questions.controller';
@Module({ imports: [ConfigModule, AuthModule, MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: QuestionGroup.name, schema: QuestionGroupSchema }, { name: QuestionOccurrence.name, schema: QuestionOccurrenceSchema }, { name: QuestionGroupHistory.name, schema: QuestionGroupHistorySchema }]), BullModule.registerQueue({ name: 'analysis-queue' }, { name: 'question-grouping-queue' })], controllers: [QuestionsController, AnalysisRecoveryController], providers: [GroqService, AnalysisProcessor, QuestionGroupingProcessor, AnalysisRecoveryScheduler, AnalysisScheduler], exports: [BullModule, AnalysisScheduler] })
export class AnalysisModule {}
