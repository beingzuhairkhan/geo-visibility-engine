import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

@Injectable()
export class IndexBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IndexBootstrapService.name);
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    const models = this.connection.modelNames();
    await this.upgradeExistingTtlIndexes(models);
    const results = await Promise.allSettled(models.map((name) => this.connection.model(name).createIndexes()));
    const failed = results.flatMap((result, index) => result.status === 'rejected' ? [{ model: models[index], reason: result.reason }] : []);
    if (failed.length) {
      for (const item of failed) this.logger.error(`Index creation failed for ${item.model}: ${item.reason instanceof Error ? item.reason.message : String(item.reason)}`);
      throw new Error(`Database index creation failed for ${failed.map((item) => item.model).join(', ')}`);
    }
    this.logger.log(`Created or verified declared indexes for ${models.length} MongoDB models`);
  }

  private async upgradeExistingTtlIndexes(models: string[]) {
    for (const name of models) {
      const model = this.connection.model(name);
      const collection = model.collection;
      const indexes = await collection.indexes().catch(() => []);
      for (const [keys, options] of model.schema.indexes()) {
        if (options.expireAfterSeconds === undefined) continue;
        const existing = indexes.find((index) => JSON.stringify(index.key) === JSON.stringify(keys));
        if (!existing || existing.expireAfterSeconds !== undefined) continue;
        await this.connection.db!.command({
          collMod: collection.collectionName,
          index: { name: existing.name, expireAfterSeconds: options.expireAfterSeconds },
        });
        this.logger.log(`Enabled TTL on existing ${name}.${existing.name} index`);
      }
    }
  }
}
