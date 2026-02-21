import { db } from './db';
import { alerts, type Alert, type InsertAlert } from '../shared/schema';
import { desc, eq } from 'drizzle-orm';

export interface IStorage {
  createAlert(data: InsertAlert): Promise<Alert>;
  getAlerts(limit?: number): Promise<Alert[]>;
  resolveAlert(id: number): Promise<Alert | null>;
  getAlertById(id: number): Promise<Alert | null>;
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
}

export const storage = new DatabaseStorage();
