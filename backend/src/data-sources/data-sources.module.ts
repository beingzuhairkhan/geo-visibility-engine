import { Module } from '@nestjs/common';
import { SerperIndexedSearchProvider } from './serper.provider';

@Module({ providers: [SerperIndexedSearchProvider], exports: [SerperIndexedSearchProvider] })
export class DataSourcesModule {}
