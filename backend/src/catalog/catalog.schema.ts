import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { workspaceScopePlugin } from '../auth/workspace-scope';

@Schema({ timestamps: true })
export class Brand {
  @Prop({ required: true, index: true }) name: string;
  @Prop({ required: true, lowercase: true, index: true }) slug: string;
  @Prop() website?: string;
  @Prop({ default: false }) isPrimary: boolean;
}
export type BrandDocument = HydratedDocument<Brand>;
export const BrandSchema = SchemaFactory.createForClass(Brand);
BrandSchema.plugin(workspaceScopePlugin);
BrandSchema.index({ workspaceId: 1, name: 1 }, { unique: true });
BrandSchema.index({ workspaceId: 1, slug: 1 }, { unique: true });

@Schema({ timestamps: true })
export class Competitor {
  @Prop({ type: Types.ObjectId, ref: Brand.name, required: true, index: true }) brandId: Types.ObjectId;
  @Prop({ default: true }) enabled: boolean;
}
export type CompetitorDocument = HydratedDocument<Competitor>;
export const CompetitorSchema = SchemaFactory.createForClass(Competitor);
CompetitorSchema.plugin(workspaceScopePlugin);

@Schema({ timestamps: true })
export class Product {
  @Prop({ type: Types.ObjectId, ref: Brand.name, required: true, index: true }) brandId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ required: true, index: true }) canonicalUrl: string;
  @Prop({ required: true }) sourceUrl: string;
  @Prop({ maxlength: 4000 }) description?: string;
  @Prop({ default: 'hair_care' }) category: string;
  @Prop({ default: 'public_product_page' }) verificationSource: string;
  @Prop() verifiedAt?: Date;
  @Prop({ default: false }) active: boolean;
}
export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);
ProductSchema.plugin(workspaceScopePlugin);
CompetitorSchema.index({ workspaceId: 1, brandId: 1 }, { unique: true });
ProductSchema.index({ workspaceId: 1, canonicalUrl: 1 }, { unique: true });
ProductSchema.index({ workspaceId: 1, brandId: 1, category: 1, active: 1 });
