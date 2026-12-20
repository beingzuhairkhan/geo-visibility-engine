import { Module } from '@nestjs/common';
import { SerperIndexedSearchProvider } from './serper.provider';
import { SerpApiProvider } from './serpapi.provider';
import { DataSourcesController } from './data-sources.controller';
import { AuthModule } from '../auth/auth.module';
import { MongooseModule } from '@nestjs/mongoose';
import { ProviderConfiguration, ProviderConfigurationSchema } from './provider-configuration.schema';

@Module({ imports: [AuthModule, MongooseModule.forFeature([{ name: ProviderConfiguration.name, schema: ProviderConfigurationSchema }])], controllers: [DataSourcesController], providers: [SerperIndexedSearchProvider, SerpApiProvider], exports: [SerperIndexedSearchProvider, SerpApiProvider] })
export class DataSourcesModule {}
