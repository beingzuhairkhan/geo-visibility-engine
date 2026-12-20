import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';
@Schema({ timestamps: true })
export class QuestionGroup {
  @Prop({ required: true, index: true }) groupId: string;
  @Prop({ required: true, trim: true }) canonicalQuestion: string;
  @Prop({ required: true, index: true }) normalizedQuestion: string;
  @Prop({ type: [String], default: [] }) alternativeQuestions: string[];
  @Prop({ default: 'unknown', index: true }) category: string;
  @Prop({ default: 'informational', index: true }) intent: string;
  @Prop({ default: 0, min: 0, index: true }) mentions: number;
  @Prop({ index: true }) firstSeenAt?: Date;
  @Prop({ index: true }) latestDate?: Date;
  @Prop({ default: 0 }) recencyScore: number;
  @Prop({ default: 0 }) frequencyScore: number;
  @Prop({ default: 0, min: 0, max: 1 }) purchaseIntentScore: number;
  @Prop({ default: 0 }) sourceDiversity: number;
  @Prop({ default: 0, index: true }) priorityScore: number;
  @Prop({ type: [String], default: [] }) sourcePlatforms: string[];
  @Prop({ type: [String], default: [] }) exampleUrls: string[];
  @Prop({ type: [String], default: [] }) relatedBrands: string[];
  @Prop({ type: [String], default: [] }) painPoints: string[];
  @Prop({ default: true, index: true }) isContentOpportunity: boolean;
}
export type QuestionGroupDocument = HydratedDocument<QuestionGroup>;
export const QuestionGroupSchema = SchemaFactory.createForClass(QuestionGroup);
QuestionGroupSchema.plugin(workspaceScopePlugin);
QuestionGroupSchema.index({ workspaceId: 1, groupId: 1 }, { unique: true });
QuestionGroupSchema.index({ workspaceId: 1, priorityScore: -1, latestDate: -1 });

@Schema({ timestamps: true })
export class QuestionOccurrence {
  @Prop({ required: true, index: true }) groupId: string;
  @Prop({ required: true, index: true }) signalId: string;
}
export type QuestionOccurrenceDocument = HydratedDocument<QuestionOccurrence>;
export const QuestionOccurrenceSchema = SchemaFactory.createForClass(QuestionOccurrence);
QuestionOccurrenceSchema.plugin(workspaceScopePlugin);
QuestionOccurrenceSchema.index({ workspaceId: 1, groupId: 1, signalId: 1 }, { unique: true });

@Schema({ timestamps: true })
export class QuestionGroupHistory {
  @Prop({ required: true, index: true }) groupId: string;
  @Prop({ required: true, enum: ['RENAME', 'MERGE', 'SPLIT', 'REVIEW'] }) action: string;
  @Prop({ required: true }) actorId: string;
  @Prop({ type: Object }) details?: Record<string, unknown>;
}
export type QuestionGroupHistoryDocument = HydratedDocument<QuestionGroupHistory>;
export const QuestionGroupHistorySchema = SchemaFactory.createForClass(QuestionGroupHistory);
QuestionGroupHistorySchema.plugin(workspaceScopePlugin);
QuestionGroupHistorySchema.index({ workspaceId: 1, groupId: 1, createdAt: -1 });
