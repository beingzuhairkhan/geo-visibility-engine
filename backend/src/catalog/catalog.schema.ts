import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Brand {
  @Prop({ required: true, unique: true, index: true }) name: string;
  @Prop({ required: true, unique: true, lowercase: true, index: true }) slug: string;
  @Prop() website?: string;
  @Prop({ default: false }) isPrimary: boolean;
}
export type BrandDocument = HydratedDocument<Brand>;
export const BrandSchema = SchemaFactory.createForClass(Brand);

@Schema({ timestamps: true })
export class Competitor {
  @Prop({ type: Types.ObjectId, ref: Brand.name, required: true, index: true }) brandId: Types.ObjectId;
  @Prop({ default: true }) enabled: boolean;
}
export type CompetitorDocument = HydratedDocument<Competitor>;
export const CompetitorSchema = SchemaFactory.createForClass(Competitor);

@Schema({ timestamps: true })
export class Product {
  @Prop({ type: Types.ObjectId, ref: Brand.name, required: true, index: true }) brandId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ required: true, unique: true, index: true }) canonicalUrl: string;
  @Prop({ required: true }) sourceUrl: string;
  @Prop({ maxlength: 4000 }) description?: string;
  @Prop({ default: 'hair_care' }) category: string;
  @Prop({ default: 'public_product_page' }) verificationSource: string;
  @Prop() verifiedAt?: Date;
  @Prop({ default: false }) active: boolean;
}
export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);
CompetitorSchema.index({ brandId: 1 }, { unique: true });
ProductSchema.index({ brandId: 1, category: 1, active: 1 });
