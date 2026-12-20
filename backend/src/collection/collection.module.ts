import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from '../auth/auth.module';
import { DataSourcesModule } from '../data-sources/data-sources.module';
import { CollectedSignal, CollectedSignalSchema } from './collected-signal.schema';
import { CollectionRun, CollectionRunSchema } from './collection.schema';
import { CollectionController } from './collection.controller';
import { CollectionService } from './collection.service';
import { CollectionProcessor } from './collection.processor';
import { SignalObservation, SignalObservationSchema } from './signal-observation.schema';
import { CollectionScheduler } from './collection.scheduler';
import { PipelineExecution, PipelineExecutionSchema } from './pipeline-execution.schema';
import { JobsController, SignalsController } from './jobs.controller';
@Module({ imports: [MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: CollectionRun.name, schema: CollectionRunSchema }, { name: SignalObservation.name, schema: SignalObservationSchema }, { name: PipelineExecution.name, schema: PipelineExecutionSchema }]), BullModule.registerQueue({ name: 'collection-queue', defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } } }), BullModule.registerQueue({ name: 'analysis-queue' }), DataSourcesModule, AuthModule], controllers: [CollectionController, JobsController, SignalsController], providers: [CollectionService, CollectionProcessor, CollectionScheduler], exports: [CollectionService, CollectionScheduler] })
export class CollectionModule {}
