import { pgTable, text, timestamp, doublePrecision, boolean, serial } from 'drizzle-orm/pg-core';
import { createInsertSchema } from 'drizzle-zod';
import { z } from 'zod';

export const alerts = pgTable('alerts', {
  id: serial('id').primaryKey(),
  alertType: text('alert_type').notNull(),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
  confidenceScore: doublePrecision('confidence_score').notNull(),
  status: text('status').notNull().default('Pending'),
  isHighPriority: boolean('is_high_priority').notNull().default(false),
  patientId: text('patient_id'),
  roomNumber: text('room_number'),
  bodyPosition: text('body_position'),
  detectionSource: text('detection_source'),
});

export const insertAlertSchema = createInsertSchema(alerts).omit({
  id: true,
  timestamp: true,
});

export type InsertAlert = {
  alertType: string;
  confidenceScore: number;
  status?: string;
  isHighPriority?: boolean;
  patientId?: string | null;
  roomNumber?: string | null;
  bodyPosition?: string | null;
  detectionSource?: string | null;
};
export type Alert = typeof alerts.$inferSelect;

export * from "./models/auth";
