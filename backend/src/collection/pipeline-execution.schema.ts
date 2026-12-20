import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';
@Schema({ timestamps: true })
export class PipelineExecution {
  @Prop({ required: true, index: true }) executionId: string;
  @Prop({ required: true, index: true }) runId: string;
  @Prop({ required: true, enum: ['COLLECT', 'ANALYZE', 'GROUP', 'RANK', 'EXPORT'] }) stage: string;
  @Prop({ required: true, enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRYING'], default: 'PENDING', index: true }) status: string;
  @Prop({ default: 0 }) attempt: number;
  @Prop() startedAt?: Date;
  @Prop() completedAt?: Date;
  @Prop() errorCode?: string;
  @Prop() errorMessage?: string;
}
export type PipelineExecutionDocument = HydratedDocument<PipelineExecution>;
export const PipelineExecutionSchema = SchemaFactory.createForClass(PipelineExecution);
PipelineExecutionSchema.plugin(workspaceScopePlugin);
PipelineExecutionSchema.index({ workspaceId: 1, executionId: 1 }, { unique: true });
PipelineExecutionSchema.index({ workspaceId: 1, runId: 1, stage: 1 }, { unique: true });
PipelineExecutionSchema.index({ workspaceId: 1, status: 1, updatedAt: 1 });
