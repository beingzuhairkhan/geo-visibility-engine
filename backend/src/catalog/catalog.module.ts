import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Brand, BrandSchema, Competitor, CompetitorSchema, Product, ProductSchema } from './catalog.schema';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
@Module({ imports: [AuthModule, MongooseModule.forFeature([{ name: Brand.name, schema: BrandSchema }, { name: Competitor.name, schema: CompetitorSchema }, { name: Product.name, schema: ProductSchema }])], controllers: [CatalogController], providers: [CatalogService] })
export class CatalogModule {}
