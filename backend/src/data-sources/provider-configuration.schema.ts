import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
@Schema({ timestamps: true })
export class ProviderConfiguration {
  @Prop({ required: true, unique: true, index: true }) provider: string;
  @Prop({ default: false, index: true }) enabled: boolean;
  @Prop({ default: 2, min: 1, max: 100 }) concurrency: number;
  @Prop({ default: 30, min: 1, max: 10000 }) requestsPerMinute: number;
  @Prop({ default: 15000, min: 1000, max: 120000 }) timeoutMs: number;
  @Prop() lastSuccessAt?: Date;
  @Prop() lastErrorAt?: Date;
  @Prop() lastErrorCode?: string;
}
export type ProviderConfigurationDocument = HydratedDocument<ProviderConfiguration>;
export const ProviderConfigurationSchema = SchemaFactory.createForClass(ProviderConfiguration);
