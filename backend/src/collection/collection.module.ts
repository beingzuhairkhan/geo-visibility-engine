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
@Module({ imports: [MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: CollectionRun.name, schema: CollectionRunSchema }]), BullModule.registerQueue({ name: 'collection-queue', defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } } }), DataSourcesModule, AuthModule], controllers: [CollectionController], providers: [CollectionService, CollectionProcessor], exports: [CollectionService] })
export class CollectionModule {}
