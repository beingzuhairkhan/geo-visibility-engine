import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsMongoId, IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/auth.schemas';
import { CatalogService } from './catalog.service';
class BrandDto { @IsString() @MinLength(2) name: string; @IsString() @MinLength(2) slug: string; @IsOptional() @IsUrl() website?: string; @IsOptional() @IsBoolean() isPrimary?: boolean; }
class UpdateBrandDto { @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsString() @MinLength(2) slug?: string; @IsOptional() @IsUrl() website?: string; @IsOptional() @IsBoolean() isPrimary?: boolean; }
class ProductDto { @IsMongoId() brandId: string; @IsString() @MinLength(2) name: string; @IsUrl() canonicalUrl: string; @IsUrl() sourceUrl: string; @IsOptional() @IsString() @MaxLength(4000) description?: string; @IsString() category: string; @IsOptional() @IsBoolean() active?: boolean; }
class UpdateProductDto { @IsOptional() @IsMongoId() brandId?: string; @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsUrl() canonicalUrl?: string; @IsOptional() @IsUrl() sourceUrl?: string; @IsOptional() @IsString() @MaxLength(4000) description?: string; @IsOptional() @IsString() category?: string; @IsOptional() @IsBoolean() active?: boolean; }
class EnabledDto { @IsBoolean() enabled: boolean; }
class CompetitorDto { @IsMongoId() brandId: string; }
@Controller() @UseGuards(JwtAuthGuard, RolesGuard)
export class CatalogController {
  constructor(private catalog: CatalogService) {}
  @Get('brands') brands() { return this.catalog.listBrands(); }
  @Post('brands') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) createBrand(@Body() body: BrandDto) { return this.catalog.createBrand(body); }
  @Patch('brands/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) updateBrand(@Param('id') id: string, @Body() body: UpdateBrandDto) { return this.catalog.updateBrand(id, body); }
  @Delete('brands/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) deleteBrand(@Param('id') id: string) { return this.catalog.deleteBrand(id); }
  @Get('competitors') competitors() { return this.catalog.listCompetitors(); }
  @Post('competitors') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) createCompetitor(@Body() body: CompetitorDto) { return this.catalog.createCompetitor(body.brandId); }
  @Patch('competitors/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) competitor(@Param('id') id: string, @Body() body: EnabledDto) { return this.catalog.updateCompetitor(id, body.enabled); }
  @Delete('competitors/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) deleteCompetitor(@Param('id') id: string) { return this.catalog.deleteCompetitor(id); }
  @Get('products') products() { return this.catalog.listProducts(); }
  @Post('products') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) createProduct(@Body() body: ProductDto) { return this.catalog.createProduct(body); }
  @Patch('products/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) updateProduct(@Param('id') id: string, @Body() body: UpdateProductDto) { return this.catalog.updateProduct(id, body); }
  @Delete('products/:id') @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN) deleteProduct(@Param('id') id: string) { return this.catalog.deleteProduct(id); }
}
