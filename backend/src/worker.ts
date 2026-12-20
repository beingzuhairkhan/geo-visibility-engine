import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrapWorker() {
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  const logger = new Logger('Worker');
  logger.log('BullMQ workers and configured schedules are active');
  const shutdown = async (signal: string) => { logger.log(`Received ${signal}; closing workers`); await app.close(); process.exit(0); };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
void bootstrapWorker();
