import { AsyncLocalStorage } from 'node:async_hooks';
import { ForbiddenException } from '@nestjs/common';
import { Schema as MongooseSchema, Types } from 'mongoose';

export const DEFAULT_WORKSPACE_ID = '000000000000000000000001';

export type WorkspacePrincipal = {
  workspaceId?: string;
  role?: string;
  isPlatformAdmin?: boolean;
};

const workspaceStorage = new AsyncLocalStorage<WorkspacePrincipal>();

export class WorkspaceContext {
  static run<T>(principal: WorkspacePrincipal, callback: () => T): T {
    return workspaceStorage.run(principal, callback);
  }

  static runWorkspace<T>(workspaceId: string, callback: () => T): T {
    return this.run({ workspaceId }, callback);
  }

  static principal(): WorkspacePrincipal | undefined {
    return workspaceStorage.getStore();
  }

  static filter(): { workspaceId: Types.ObjectId } | undefined {
    const principal = workspaceStorage.getStore();
    if (principal?.isPlatformAdmin || principal?.role === 'SUPER_ADMIN') return undefined;
    const workspaceId = principal?.workspaceId ?? DEFAULT_WORKSPACE_ID;
    if (!Types.ObjectId.isValid(workspaceId)) throw new ForbiddenException('A valid workspace membership is required');
    return { workspaceId: new Types.ObjectId(workspaceId) };
  }

  static currentWorkspaceId(): string {
    return String(WorkspaceContext.filter()?.workspaceId ?? DEFAULT_WORKSPACE_ID);
  }

  static writeWorkspaceId(existing?: unknown): Types.ObjectId {
    const principal = workspaceStorage.getStore();
    if (principal?.workspaceId && !principal.isPlatformAdmin && principal.role !== 'SUPER_ADMIN') {
      return new Types.ObjectId(principal.workspaceId);
    }
    if (existing && Types.ObjectId.isValid(String(existing))) return new Types.ObjectId(String(existing));
    return new Types.ObjectId(DEFAULT_WORKSPACE_ID);
  }
}

export function workspaceScopePlugin(schema: MongooseSchema) {
  if (!schema.path('workspaceId')) schema.add({ workspaceId: { type: MongooseSchema.Types.ObjectId, ref: 'Workspace', required: true, index: true } });
  const operations = ['find', 'findOne', 'countDocuments', 'distinct', 'updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'deleteOne', 'deleteMany', 'replaceOne'] as const;
  for (const operation of operations) {
    schema.pre(operation, function() {
      const scope = WorkspaceContext.filter();
      const update = this.getUpdate() as Record<string, unknown> | null;
      const upsertScope = !scope && this.getOptions().upsert ? { workspaceId: WorkspaceContext.writeWorkspaceId() } : scope;
      if (!upsertScope) return;
      this.setQuery({ ...this.getQuery(), ...upsertScope });
      if (!update) return;
      if (operation === 'replaceOne') {
        this.setUpdate({ ...update, workspaceId: upsertScope.workspaceId });
        return;
      }
      const set = (update.$set ?? {}) as Record<string, unknown>;
      const setOnInsert = (update.$setOnInsert ?? {}) as Record<string, unknown>;
      const unset = { ...((update.$unset ?? {}) as Record<string, unknown>) };
      const workspaceId = upsertScope?.workspaceId ?? WorkspaceContext.writeWorkspaceId();
      const hasSet = Object.keys(set).length > 0 || Boolean(update.$set);
      const hasSetOnInsert = Object.keys(setOnInsert).length > 0 || Boolean(update.$setOnInsert) || this.getOptions().upsert;
      const scopedSet = { ...set };
      const scopedSetOnInsert = { ...setOnInsert };
      if (hasSet) {
        scopedSet.workspaceId = workspaceId;
        delete scopedSetOnInsert.workspaceId;
      } else if (hasSetOnInsert) {
        scopedSetOnInsert.workspaceId = workspaceId;
      }
      const hasScopedSetOnInsert = Object.keys(scopedSetOnInsert).length > 0;
      delete unset.workspaceId;
      this.setUpdate({
        ...update,
        ...(hasSet ? { $set: scopedSet } : {}),
        ...(hasScopedSetOnInsert ? { $setOnInsert: scopedSetOnInsert } : {}),
        ...(Object.keys(unset).length || update.$unset ? { $unset: unset } : {}),
      });
    });
  }
  schema.pre('aggregate', function() {
    const scope = WorkspaceContext.filter();
    if (scope) this.pipeline().unshift({ $match: scope });
  });
  schema.pre('save', function() {
    const workspaceId = this.get('workspaceId');
    if (this.isNew || WorkspaceContext.principal()?.workspaceId || !workspaceId) {
      this.set('workspaceId', WorkspaceContext.writeWorkspaceId(workspaceId));
    }
  });
  schema.pre('insertMany', function(...args: unknown[]) {
    const documents = args.find((value): value is Record<string, unknown>[] => Array.isArray(value));
    if (!documents) return;
    for (const document of documents) {
      document.workspaceId = WorkspaceContext.writeWorkspaceId(document.workspaceId);
    }
  });
}
