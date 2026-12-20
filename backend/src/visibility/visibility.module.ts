import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { BenchmarkQuestion, BenchmarkQuestionSchema, VisibilityResult, VisibilityResultSchema, VisibilityRun, VisibilityRunSchema } from './visibility.schema';
import { VisibilityController } from './visibility.controller';
import { VisibilityService } from './visibility.service';
@Module({ imports: [AuthModule, MongooseModule.forFeature([{ name: BenchmarkQuestion.name, schema: BenchmarkQuestionSchema }, { name: VisibilityRun.name, schema: VisibilityRunSchema }, { name: VisibilityResult.name, schema: VisibilityResultSchema }])], controllers: [VisibilityController], providers: [VisibilityService] })
export class VisibilityModule {}
