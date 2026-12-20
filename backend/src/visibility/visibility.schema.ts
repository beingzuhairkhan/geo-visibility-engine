import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';
@Schema({ timestamps: true })
export class BenchmarkQuestion {
  @Prop({ required: true, index: true }) questionId: string;
  @Prop({ required: true }) question: string;
  @Prop({ required: true, index: true }) setVersion: string;
  @Prop({ default: true }) enabled: boolean;
}
export type BenchmarkQuestionDocument = HydratedDocument<BenchmarkQuestion>;
export const BenchmarkQuestionSchema = SchemaFactory.createForClass(BenchmarkQuestion);
BenchmarkQuestionSchema.plugin(workspaceScopePlugin);
BenchmarkQuestionSchema.index({ workspaceId: 1, questionId: 1 }, { unique: true });
@Schema({ timestamps: true })
export class VisibilityRun {
  @Prop({ required: true, index: true }) runId: string;
  @Prop({ required: true, index: true }) runDate: Date;
  @Prop({ required: true }) modelProvider: string;
  @Prop({ required: true }) model: string;
  @Prop({ required: true }) benchmarkSetVersion: string;
  @Prop({ required: true }) totalQuestions: number;
  @Prop({ enum: ['RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED'], default: 'RUNNING', index: true }) status: string;
}
export type VisibilityRunDocument = HydratedDocument<VisibilityRun>;
export const VisibilityRunSchema = SchemaFactory.createForClass(VisibilityRun);
VisibilityRunSchema.plugin(workspaceScopePlugin);
VisibilityRunSchema.index({ workspaceId: 1, runId: 1 }, { unique: true });
@Schema({ timestamps: true })
export class VisibilityResult {
  @Prop({ required: true, index: true }) runId: string;
  @Prop({ required: true, index: true }) questionId: string;
  @Prop({ required: true }) question: string;
  @Prop({ required: true }) model: string;
  @Prop({ required: true }) modelProvider: string;
  @Prop({ required: true, default: 'groq-benchmark-v1' }) promptVersion: string;
  @Prop({ required: true, default: Date.now, index: true }) measuredAt: Date;
  @Prop({ required: true }) generatedAnswer: string;
  @Prop({ type: [String], default: [] }) brandsMentioned: string[];
  @Prop({ type: [String], default: [] }) citations: string[];
  @Prop({ default: 'UNVERIFIED_MODEL_OUTPUT', enum: ['UNVERIFIED_MODEL_OUTPUT', 'VERIFIED'] }) citationStatus: string;
  @Prop({ type: [Object], default: [] }) citationVerifications: Record<string, unknown>[];
  @Prop({ required: true, default: false }) valid: boolean;
  @Prop() latencyMs?: number;
  @Prop() promptTokens?: number;
  @Prop() completionTokens?: number;
  @Prop() error?: string;
}
export type VisibilityResultDocument = HydratedDocument<VisibilityResult>;
export const VisibilityResultSchema = SchemaFactory.createForClass(VisibilityResult);
VisibilityResultSchema.plugin(workspaceScopePlugin);
VisibilityResultSchema.index({ workspaceId: 1, runId: 1, questionId: 1, modelProvider: 1, model: 1 }, { unique: true });
VisibilityResultSchema.index({ workspaceId: 1, measuredAt: -1, modelProvider: 1, model: 1 });
