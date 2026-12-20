import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';
@Schema({ timestamps: true })
export class SignalObservation {
  @Prop({ required: true, index: true }) identityKey: string;
  @Prop({ required: true, index: true }) runId: string;
  @Prop({ required: true, index: true }) provider: string;
  @Prop({ required: true }) collectionMethod: string;
  @Prop({ required: true }) keyword: string;
  @Prop({ required: true, index: true }) observedAt: Date;
  @Prop({ required: true }) contentHash: string;
}
export type SignalObservationDocument = HydratedDocument<SignalObservation>;
export const SignalObservationSchema = SchemaFactory.createForClass(SignalObservation);
SignalObservationSchema.plugin(workspaceScopePlugin);
SignalObservationSchema.index({ workspaceId: 1, identityKey: 1, runId: 1, provider: 1, keyword: 1 }, { unique: true });
SignalObservationSchema.index({ observedAt: -1, provider: 1 });
