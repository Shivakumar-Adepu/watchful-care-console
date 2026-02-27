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

/** Band strap / wearable linked to a patient for detection (which patient is wearing this band) */
export const bandStraps = pgTable('band_straps', {
  id: serial('id').primaryKey(),
  bandDeviceId: text('band_device_id').notNull().unique(),
  patientId: text('patient_id').notNull(),
  displayName: text('display_name'),
  linkedAt: timestamp('linked_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at'),
});

export const notificationPreferences = pgTable('notification_preferences', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  email: text('email'),
  phoneNumber: text('phone_number'),
  emailEnabled: boolean('email_enabled').notNull().default(true),
  smsEnabled: boolean('sms_enabled').notNull().default(true),
  alertTypes: text('alert_types').notNull().default('all'),
  minSeverity: text('min_severity').notNull().default('high'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const insertAlertSchema = createInsertSchema(alerts).omit({
  id: true,
  timestamp: true,
});

export const insertAlertSchemaRaw = createInsertSchema(alerts);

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
export const insertBandStrapSchema = createInsertSchema(bandStraps).omit({ id: true, linkedAt: true });
export type BandStrap = typeof bandStraps.$inferSelect;
export type InsertBandStrap = {
  bandDeviceId: string;
  patientId: string;
  displayName?: string | null;
  lastSeenAt?: Date | null;
};

export type Alert = typeof alerts.$inferSelect;
export type NotificationPreference = typeof notificationPreferences.$inferSelect;
export type InsertNotificationPreference = {
  userId: string;
  email?: string | null;
  phoneNumber?: string | null;
  emailEnabled?: boolean;
  smsEnabled?: boolean;
  alertTypes?: string;
  minSeverity?: string;
};

export * from "./models/auth";
