import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';
@Schema({ timestamps: true })
export class ContentDraft {
  @Prop({ type: Types.ObjectId, ref: 'Workspace', required: true, index: true }) workspaceId: Types.ObjectId;
  @Prop({ required: true, index: true }) questionGroupId: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true, enum: ['article', 'faq', 'guide'] }) contentType: string;
  @Prop({ required: true }) targetKeyword: string;
  @Prop({ required: true }) contentMarkdown: string;
  @Prop({ type: [String], default: [] }) supportingSourceUrls: string[];
  @Prop({ type: [String], default: [] }) mentionedBrands: string[];
  @Prop({ required: true }) generatedBy: string;
  @Prop({ default: 'DRAFT', enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED'], index: true }) status: string;
}
export type ContentDraftDocument = HydratedDocument<ContentDraft>;
export const ContentDraftSchema = SchemaFactory.createForClass(ContentDraft);
ContentDraftSchema.plugin(workspaceScopePlugin);
ContentDraftSchema.index({ workspaceId: 1, questionGroupId: 1, contentType: 1, createdAt: -1 });

@Schema({ timestamps: true })
export class ContentOpportunity {
  @Prop({ required: true, index: true }) questionGroupId: string;
  @Prop({ required: true }) targetQuestion: string;
  @Prop({ default: 'informational' }) intent: string;
  @Prop({ type: [String], default: [] }) painPoints: string[];
  @Prop({ type: [String], default: [] }) supportingSourceUrls: string[];
  @Prop({ default: 0, min: 0, index: true }) opportunityScore: number;
  @Prop({ default: 'DRAFT', enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED'], index: true }) status: string;
  @Prop() recommendedFormat?: string;
  @Prop() suggestedTitle?: string;
}
export type ContentOpportunityDocument = HydratedDocument<ContentOpportunity>;
export const ContentOpportunitySchema = SchemaFactory.createForClass(ContentOpportunity);
ContentOpportunitySchema.plugin(workspaceScopePlugin);
ContentOpportunitySchema.index({ workspaceId: 1, questionGroupId: 1 }, { unique: true });
ContentOpportunitySchema.index({ workspaceId: 1, opportunityScore: -1, updatedAt: -1 });
