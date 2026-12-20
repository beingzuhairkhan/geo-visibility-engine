import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { HealthController } from './health.controller';
import { AuthModule } from '../auth/auth.module';
import { MongooseModule } from '@nestjs/mongoose';
import { CollectedSignal, CollectedSignalSchema } from '../collection/collected-signal.schema';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([{ name: CollectedSignal.name, schema: CollectedSignalSchema }]),
    BullModule.registerQueue(
      { name: 'health-check' },
      { name: 'collection-queue' },
      { name: 'analysis-queue' },
      { name: 'question-grouping-queue' },
      { name: 'visibility-queue' },
    ),
  ],
  controllers: [HealthController],
})
export class HealthModule {}
