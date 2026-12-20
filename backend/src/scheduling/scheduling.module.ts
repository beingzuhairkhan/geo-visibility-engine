import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { AnalysisModule } from '../analysis/analysis.module';
import { CollectionModule } from '../collection/collection.module';
import { ExportsModule } from '../exports/exports.module';
import { VisibilityModule } from '../visibility/visibility.module';
import { ScheduledTaskController } from './scheduled-task.controller';
import { ScheduledTask, ScheduledTaskSchema } from './scheduled-task.schema';
import { ScheduledTaskService } from './scheduled-task.service';

@Module({
  imports: [
    AuthModule,
    AnalysisModule,
    CollectionModule,
    ExportsModule,
    VisibilityModule,
    MongooseModule.forFeature([{ name: ScheduledTask.name, schema: ScheduledTaskSchema }]),
  ],
  controllers: [ScheduledTaskController],
  providers: [ScheduledTaskService],
  exports: [ScheduledTaskService],
})
export class SchedulingModule {}
