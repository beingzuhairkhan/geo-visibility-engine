import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
@Schema({ timestamps: true })
export class CollectionRun {
  @Prop({ required: true, unique: true, index: true }) runId: string;
  @Prop({ required: true, index: true }) startedAt: Date;
  @Prop() completedAt?: Date;
  @Prop({ enum: ['RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'], default: 'RUNNING', index: true }) status: string;
  @Prop({ default: false, index: true }) cancelRequested: boolean;
  @Prop({ type: [String], default: [] }) queries: string[];
  @Prop({ type: [String], default: [] }) sourcesAttempted: string[];
  @Prop({ default: 0 }) recordsCollected: number;
  @Prop({ default: 0 }) newRecords: number;
  @Prop({ default: 0 }) duplicateRecords: number;
  @Prop({ type: [String], default: [] }) errors: string[];
}
export type CollectionRunDocument = HydratedDocument<CollectionRun>;
export const CollectionRunSchema = SchemaFactory.createForClass(CollectionRun);
