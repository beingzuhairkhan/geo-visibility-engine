import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Brand, BrandDocument, Competitor, CompetitorDocument, Product, ProductDocument } from './catalog.schema';
import { VERIFIED_PILGRIM_PRODUCTS } from './verified-pilgrim-products';

const BRAND_SEEDS = [
  { name: 'Pilgrim', slug: 'pilgrim', website: 'https://discoverpilgrim.com/', isPrimary: true },
  { name: 'Minimalist', slug: 'minimalist', isPrimary: false }, { name: 'Mamaearth', slug: 'mamaearth', isPrimary: false },
  { name: 'The Derma Co', slug: 'the-derma-co', isPrimary: false }, { name: 'Plum', slug: 'plum', isPrimary: false }, { name: 'WOW Skin Science', slug: 'wow-skin-science', isPrimary: false },
];
@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(@InjectModel(Brand.name) private brands: Model<BrandDocument>, @InjectModel(Competitor.name) private competitors: Model<CompetitorDocument>, @InjectModel(Product.name) private products: Model<ProductDocument>) {}
  async onModuleInit() { await this.seed(); }
  async seed() {
    for (const brand of BRAND_SEEDS) await this.brands.updateOne({ slug: brand.slug }, { $setOnInsert: brand }, { upsert: true });
    const stored = await this.brands.find({ slug: { $in: BRAND_SEEDS.filter((b) => !b.isPrimary).map((b) => b.slug) } }).select('_id').lean();
    for (const brand of stored) await this.competitors.updateOne({ brandId: brand._id }, { $setOnInsert: { brandId: brand._id, enabled: true } }, { upsert: true });
    const pilgrim = await this.brands.findOne({ slug: 'pilgrim' });
    if (pilgrim) for (const item of VERIFIED_PILGRIM_PRODUCTS) await this.products.updateOne({ canonicalUrl: item.canonicalUrl }, { $setOnInsert: { ...item, brandId: pilgrim._id, verificationSource: 'repository_source_reference', active: false } }, { upsert: true });
  }
  listBrands() { return this.brands.find().sort({ isPrimary: -1, name: 1 }).lean(); }
  async createBrand(input: Partial<Brand>) { return this.brands.create(input); }
  async updateBrand(id: string, input: Partial<Brand>) { const result = await this.brands.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }); if (!result) throw new NotFoundException('Brand not found'); return result; }
  listCompetitors() { return this.competitors.find().populate('brandId').lean(); }
  async updateCompetitor(id: string, enabled: boolean) { const result = await this.competitors.findByIdAndUpdate(id, { $set: { enabled } }, { new: true }); if (!result) throw new NotFoundException('Competitor not found'); return result; }
  listProducts() { return this.products.find().populate('brandId').sort({ verifiedAt: -1 }).lean(); }
  async createProduct(input: Partial<Product>) { return this.products.create({ ...input, verificationSource: 'admin_configured', active: false }); }
  async updateProduct(id: string, input: Partial<Product>) { const fields = input.active === true ? { ...input, verifiedAt: new Date(), verificationSource: 'admin_confirmed' } : input; const result = await this.products.findByIdAndUpdate(id, { $set: fields }, { new: true, runValidators: true }); if (!result) throw new NotFoundException('Product not found'); return result; }
}
