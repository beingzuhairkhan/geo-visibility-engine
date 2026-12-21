import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { z } from 'zod';
import { resolve } from 'node:path';
import { HealthModule } from './health/health.module';
import { DataSourcesModule } from './data-sources/data-sources.module';
import { AuthModule } from './auth/auth.module';
import { CollectionModule } from './collection/collection.module';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AnalysisModule } from './analysis/analysis.module';
import { ContentModule } from './content/content.module';
import { VisibilityModule } from './visibility/visibility.module';
import { ExportsModule } from './exports/exports.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { CatalogModule } from './catalog/catalog.module';
import { IndexBootstrapService } from './database/index-bootstrap.service';
import { SecurityModule } from './security/security.module';
import { RedisThrottlerStorage } from './security/redis-throttler.storage';
import { SchedulingModule } from './scheduling/scheduling.module';
import { WorkspaceContextInterceptor } from './auth/workspace.interceptor';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().optional(),
  MONGODB_URI: z.string().optional(),
  REDIS_URL: z.string().url().optional(),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_USERNAME: z.string().optional(),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_TLS: z.enum(['true', 'false']).default('false'),
  WEB_URL: z.string().url().optional(),
  FRONTEND_URL: z.string().url().optional(),
  API_URL: z.string().url().optional(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  SERPER_API_KEY: z.string().optional(),
  SERPAPI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  GROQ_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_MODEL: z.string().default('sarvam-105b'),
  HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  INITIAL_ADMIN_EMAIL: z.string().email().optional(),
  INITIAL_ADMIN_PASSWORD: z.string().optional(),
  REGISTRATION_ENABLED: z.enum(['true', 'false']).default('false'),
  COLLECTION_CRON: z.string().default('0 0 3 * * *'),
  COLLECTION_QUERIES: z.string().default([
    'site:reddit.com hair fall India question',
    'site:reddit.com hair loss India question',
    'site:reddit.com hair shedding India question',
    'site:reddit.com hair thinning India question',
    'site:reddit.com hair growth serum India question',
    'site:reddit.com rosemary oil hair growth question',
    'site:reddit.com shampoo hair fall India question',
    'site:reddit.com scalp care hair loss question',
    'site:reddit.com dandruff hair fall question',
    'site:reddit.com hair breakage India question',
    'site:quora.com hair fall India question',
    'site:quora.com hair loss India question',
    'site:quora.com hair shedding India question',
    'site:quora.com hair thinning India question',
    'site:quora.com hair growth serum India question',
    'site:quora.com rosemary oil hair growth question',
    'site:quora.com shampoo hair fall India question',
    'site:quora.com scalp care hair loss question',
    'site:quora.com dandruff hair fall question',
    'site:quora.com hair breakage India question',
  ].join('\n')),
  ANALYSIS_CRON: z.string().optional(),
  VISIBILITY_CRON: z.string().optional(),
  EXPORT_CRON: z.string().optional(),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  PROVIDER_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  PROVIDER_RATE_LIMIT: z.coerce.number().int().positive().default(30),
  BACKEND_URL: z.string().url().optional(),
  GROQ_VISIBILITY_MODELS: z.string().optional(),
}).refine((config) => Boolean(config.DATABASE_URL || config.MONGODB_URI), { message: 'DATABASE_URL or MONGODB_URI is required', path: ['DATABASE_URL'] }).refine((config) => Boolean(config.WEB_URL || config.FRONTEND_URL), { message: 'WEB_URL or FRONTEND_URL is required', path: ['WEB_URL'] }).refine((config) => Boolean(config.REDIS_URL || config.REDIS_HOST), { message: 'REDIS_URL or REDIS_HOST is required', path: ['REDIS_URL'] }).refine((config) => config.JWT_ACCESS_SECRET !== config.JWT_REFRESH_SECRET, { message: 'JWT access and refresh secrets must be different', path: ['JWT_REFRESH_SECRET'] });

@Module({
  imports: [
    // npm workspace scripts run with backend/ as the working directory, while
    // this repository keeps its shared .env at the workspace root.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '..', '.env')], validate: (config) => envSchema.parse(config) }),
    MongooseModule.forRootAsync({ inject: [ConfigService], useFactory: (config: ConfigService) => ({ uri: config.get('DATABASE_URL') || config.getOrThrow('MONGODB_URI'), serverSelectionTimeoutMS: 8000 }) }),
    BullModule.forRootAsync({ imports: [ConfigModule], inject: [ConfigService], useFactory: (config: ConfigService) => ({ connection: { ...(config.get('REDIS_URL') ? { url: config.get('REDIS_URL') } : { host: config.get('REDIS_HOST'), port: config.get('REDIS_PORT'), username: config.get('REDIS_USERNAME') || undefined, password: config.get('REDIS_PASSWORD') || undefined, tls: config.get('REDIS_TLS') === 'true' ? {} : undefined }), maxRetriesPerRequest: null, connectTimeout: 1500, enableOfflineQueue: false, retryStrategy: (times: number) => times > 3 ? null : Math.min(times * 250, 750) } }) }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      imports: [SecurityModule],
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({ throttlers: [{ ttl: 60000, limit: 60, blockDuration: 60000 }], storage }),
    }),
    SecurityModule,
    DataSourcesModule,
    AuthModule,
    CollectionModule,
    AnalysisModule,
    ContentModule,
    VisibilityModule,
    ExportsModule,
    AnalyticsModule,
    CatalogModule,
    SchedulingModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_INTERCEPTOR, useClass: WorkspaceContextInterceptor }, IndexBootstrapService],
})
export class AppModule {}
