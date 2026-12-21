import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { BenchmarkQuestion, BenchmarkQuestionSchema, VisibilityResult, VisibilityResultSchema, VisibilityRun, VisibilityRunSchema } from './visibility.schema';
import { VisibilityController } from './visibility.controller';
import { VisibilityService } from './visibility.service';
import { VisibilityProcessor } from './visibility.processor';
import { GroqVisibilityAnswerProvider, VISIBILITY_ANSWER_PROVIDER } from './visibility.provider';
import { VisibilityScheduler } from './visibility.scheduler';
@Module({ imports: [AuthModule, AiModule, BullModule.registerQueue({ name: 'visibility-queue' }), MongooseModule.forFeature([{ name: BenchmarkQuestion.name, schema: BenchmarkQuestionSchema }, { name: VisibilityRun.name, schema: VisibilityRunSchema }, { name: VisibilityResult.name, schema: VisibilityResultSchema }])], controllers: [VisibilityController], providers: [VisibilityService, VisibilityProcessor, VisibilityScheduler, GroqVisibilityAnswerProvider, { provide: VISIBILITY_ANSWER_PROVIDER, useExisting: GroqVisibilityAnswerProvider }], exports: [VisibilityScheduler] })
export class VisibilityModule {}
