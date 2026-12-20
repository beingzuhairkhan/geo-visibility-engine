import { Module } from '@nestjs/common';
import { SerperIndexedSearchProvider } from './serper.provider';
import { SerpApiProvider } from './serpapi.provider';
import { DataSourcesController } from './data-sources.controller';
import { AuthModule } from '../auth/auth.module';

@Module({ imports: [AuthModule], controllers: [DataSourcesController], providers: [SerperIndexedSearchProvider, SerpApiProvider], exports: [SerperIndexedSearchProvider, SerpApiProvider] })
export class DataSourcesModule {}
