import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsMongoId, IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { CatalogService } from './catalog.service';
import { AuthService } from '../auth/auth.service';
class BrandDto { @IsString() @MinLength(2) name: string; @IsString() @MinLength(2) slug: string; @IsOptional() @IsUrl() website?: string; @IsOptional() @IsBoolean() isPrimary?: boolean; }
class UpdateBrandDto { @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsString() @MinLength(2) slug?: string; @IsOptional() @IsUrl() website?: string; @IsOptional() @IsBoolean() isPrimary?: boolean; }
class ProductDto { @IsMongoId() brandId: string; @IsString() @MinLength(2) name: string; @IsUrl() canonicalUrl: string; @IsUrl() sourceUrl: string; @IsOptional() @IsString() @MaxLength(4000) description?: string; @IsString() category: string; @IsOptional() @IsBoolean() active?: boolean; }
class UpdateProductDto { @IsOptional() @IsMongoId() brandId?: string; @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsUrl() canonicalUrl?: string; @IsOptional() @IsUrl() sourceUrl?: string; @IsOptional() @IsString() @MaxLength(4000) description?: string; @IsOptional() @IsString() category?: string; @IsOptional() @IsBoolean() active?: boolean; }
class EnabledDto { @IsBoolean() enabled: boolean; }
class CompetitorDto { @IsMongoId() brandId: string; }
@Controller() @UseGuards(JwtAuthGuard, RolesGuard)
export class CatalogController {
  constructor(private catalog: CatalogService, private auth: AuthService) {}
  @Get('brands') brands() { return this.catalog.listBrands(); }
  @Post('brands') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async createBrand(@Body() body: BrandDto, @Req() req: any) { const item = await this.catalog.createBrand(body); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.brand_created', String(item._id)); return item; }
  @Patch('brands/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async updateBrand(@Param('id') id: string, @Body() body: UpdateBrandDto, @Req() req: any) { const item = await this.catalog.updateBrand(id, body); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.brand_updated', id); return item; }
  @Delete('brands/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async deleteBrand(@Param('id') id: string, @Req() req: any) { const item = await this.catalog.deleteBrand(id); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.brand_deleted', id); return item; }
  @Get('competitors') competitors() { return this.catalog.listCompetitors(); }
  @Post('competitors') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async createCompetitor(@Body() body: CompetitorDto, @Req() req: any) { const item = await this.catalog.createCompetitor(body.brandId); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.competitor_created', String(item._id)); return item; }
  @Patch('competitors/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async competitor(@Param('id') id: string, @Body() body: EnabledDto, @Req() req: any) { const item = await this.catalog.updateCompetitor(id, body.enabled); await this.auth.recordSensitiveAction(req.user.sub, body.enabled ? 'catalog.competitor_enabled' : 'catalog.competitor_disabled', id); return item; }
  @Delete('competitors/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async deleteCompetitor(@Param('id') id: string, @Req() req: any) { const item = await this.catalog.deleteCompetitor(id); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.competitor_deleted', id); return item; }
  @Get('products') products() { return this.catalog.listProducts(); }
  @Post('products') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async createProduct(@Body() body: ProductDto, @Req() req: any) { const item = await this.catalog.createProduct(body); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.product_created', String(item._id)); return item; }
  @Patch('products/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async updateProduct(@Param('id') id: string, @Body() body: UpdateProductDto, @Req() req: any) { const item = await this.catalog.updateProduct(id, body); await this.auth.recordSensitiveAction(req.user.sub, body.active === true ? 'catalog.product_activated' : body.active === false ? 'catalog.product_deactivated' : 'catalog.product_updated', id); return item; }
  @Delete('products/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.ADMIN) async deleteProduct(@Param('id') id: string, @Req() req: any) { const item = await this.catalog.deleteProduct(id); await this.auth.recordSensitiveAction(req.user.sub, 'catalog.product_deleted', id); return item; }
}
