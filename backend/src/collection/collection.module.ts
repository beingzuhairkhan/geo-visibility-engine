import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { DataSourcesModule } from '../data-sources/data-sources.module';
import { CollectedSignal, CollectedSignalSchema } from './collected-signal.schema';
import { CollectionRun, CollectionRunSchema } from './collection.schema';
import { CollectionController } from './collection.controller';
import { CollectionService } from './collection.service';
@Module({ imports: [MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }, { name: CollectionRun.name, schema: CollectionRunSchema }]), DataSourcesModule, AuthModule], controllers: [CollectionController], providers: [CollectionService], exports: [CollectionService] })
export class CollectionModule {}
