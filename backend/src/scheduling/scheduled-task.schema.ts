import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const SCHEDULED_TASKS = ['collection', 'analysis', 'visibility', 'export'] as const;
export type ScheduledTaskName = typeof SCHEDULED_TASKS[number];

@Schema({ timestamps: true })
export class ScheduledTask {
  @Prop({ required: true, unique: true, enum: SCHEDULED_TASKS, index: true }) task: ScheduledTaskName;
  @Prop({ required: true }) cronExpression: string;
  @Prop({ required: true }) timeZone: string;
  @Prop({ default: true }) enabled: boolean;
}

export type ScheduledTaskDocument = HydratedDocument<ScheduledTask>;
export const ScheduledTaskSchema = SchemaFactory.createForClass(ScheduledTask);
