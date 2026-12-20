import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from '../auth/auth.module';
import { BenchmarkQuestion, BenchmarkQuestionSchema, VisibilityResult, VisibilityResultSchema, VisibilityRun, VisibilityRunSchema } from './visibility.schema';
import { VisibilityController } from './visibility.controller';
import { VisibilityService } from './visibility.service';
import { VisibilityProcessor } from './visibility.processor';
@Module({ imports: [AuthModule, BullModule.registerQueue({ name: 'visibility-queue' }), MongooseModule.forFeature([{ name: BenchmarkQuestion.name, schema: BenchmarkQuestionSchema }, { name: VisibilityRun.name, schema: VisibilityRunSchema }, { name: VisibilityResult.name, schema: VisibilityResultSchema }])], controllers: [VisibilityController], providers: [VisibilityService, VisibilityProcessor] })
export class VisibilityModule {}
