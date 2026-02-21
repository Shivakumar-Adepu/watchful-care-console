import { db } from './db';
import { alerts, notificationPreferences, type Alert, type InsertAlert, type NotificationPreference, type InsertNotificationPreference } from '../shared/schema';
import { desc, eq } from 'drizzle-orm';

export interface IStorage {
  createAlert(data: InsertAlert): Promise<Alert>;
  getAlerts(limit?: number): Promise<Alert[]>;
  resolveAlert(id: number): Promise<Alert | null>;
  getAlertById(id: number): Promise<Alert | null>;
  getNotificationPreferences(userId: string): Promise<NotificationPreference | null>;
  upsertNotificationPreferences(data: InsertNotificationPreference): Promise<NotificationPreference>;
  getAllNotificationPreferences(): Promise<NotificationPreference[]>;
}

export class DatabaseStorage implements IStorage {
  async createAlert(data: InsertAlert): Promise<Alert> {
    const [alert] = await db.insert(alerts).values(data).returning();
    return alert;
  }

  async getAlerts(limit = 100): Promise<Alert[]> {
    return db.select().from(alerts).orderBy(desc(alerts.timestamp)).limit(limit);
  }

  async resolveAlert(id: number): Promise<Alert | null> {
    const [alert] = await db
      .update(alerts)
      .set({ status: 'Resolved' })
      .where(eq(alerts.id, id))
      .returning();
    return alert || null;
  }

  async getAlertById(id: number): Promise<Alert | null> {
    const [alert] = await db.select().from(alerts).where(eq(alerts.id, id));
    return alert || null;
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreference | null> {
    const [pref] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId));
    return pref || null;
  }

  async upsertNotificationPreferences(data: InsertNotificationPreference): Promise<NotificationPreference> {
    const existing = await this.getNotificationPreferences(data.userId);
    if (existing) {
      const [updated] = await db
        .update(notificationPreferences)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(notificationPreferences.userId, data.userId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(notificationPreferences).values(data).returning();
    return created;
  }

  async getAllNotificationPreferences(): Promise<NotificationPreference[]> {
    return db.select().from(notificationPreferences);
  }
}

export const storage = new DatabaseStorage();
