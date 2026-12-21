import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';

export type CollectedSignalDocument = HydratedDocument<CollectedSignal>;
export enum ProcessingStatus { PENDING = 'PENDING', PROCESSING = 'PROCESSING', COMPLETED = 'COMPLETED', FAILED = 'FAILED', RETRYING = 'RETRYING', SKIPPED = 'SKIPPED' }

@Schema({ timestamps: true, minimize: false })
export class CollectedSignal {
  @Prop({ type: Types.ObjectId, ref: 'Workspace', required: true, index: true }) workspaceId: Types.ObjectId;
  @Prop({ required: true, index: true }) sourcePlatform: string;
  @Prop({ required: true, index: true }) provider: string;
  @Prop({ type: [String], default: [] }) providers: string[];
  @Prop({ required: true, index: true }) collectionMethod: string;
  @Prop() sourceUrl?: string;
  @Prop({ index: true }) canonicalUrl?: string;
  @Prop() externalId?: string;
  @Prop() title?: string;
  @Prop() content?: string;
  @Prop() snippet?: string;
  @Prop({ index: true }) keyword?: string;
  @Prop({ default: 'search_result' }) contentType: string;
  @Prop() publishedAt?: Date;
  @Prop({ required: true }) firstSeenAt: Date;
  @Prop({ required: true, index: true }) lastSeenAt: Date;
  @Prop({ required: true, default: 1, min: 1 }) observationCount: number;
  @Prop({ required: true, default: Date.now, index: true }) lastCollectedAt: Date;
  @Prop() language?: string;
  @Prop({ type: Object, default: {} }) metadata: Record<string, unknown>;
  @Prop({ required: true, index: true }) contentHash: string;
  @Prop({ required: true, index: true }) identityKey: string;
  @Prop({ enum: ProcessingStatus, default: ProcessingStatus.PENDING, index: true }) processingStatus: ProcessingStatus;
  @Prop({ default: 1 }) normalizationVersion: number;
  @Prop({ default: 0 }) attemptCount: number;
  @Prop() workerId?: string;
  @Prop() lockedAt?: Date;
  @Prop() leaseExpiresAt?: Date;
  @Prop({ type: Object }) analysis?: Record<string, unknown>;
  @Prop() analysisError?: string;
  @Prop() analysisErrorStack?: string;
  @Prop() analysisProvider?: string;
  @Prop() analysisModel?: string;
  @Prop() analysisLatencyMs?: number;
  @Prop() analysisPromptVersion?: string;
  @Prop() analysisPromptTokens?: number;
  @Prop() analysisCompletionTokens?: number;
  @Prop() rejectionReason?: string;
  @Prop() rejectedAt?: Date;
}

export const CollectedSignalSchema = SchemaFactory.createForClass(CollectedSignal);
CollectedSignalSchema.plugin(workspaceScopePlugin);
CollectedSignalSchema.index({ workspaceId: 1, identityKey: 1 }, { unique: true });
CollectedSignalSchema.index({ workspaceId: 1, sourcePlatform: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } });
CollectedSignalSchema.index({ workspaceId: 1, sourcePlatform: 1, canonicalUrl: 1 }, { unique: true, partialFilterExpression: { canonicalUrl: { $type: 'string' } } });
CollectedSignalSchema.index({ contentHash: 1, lastSeenAt: -1 });
CollectedSignalSchema.index({ workspaceId: 1, lastSeenAt: -1, contentHash: 1 });
CollectedSignalSchema.index({ processingStatus: 1, leaseExpiresAt: 1 });
