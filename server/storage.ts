import { db } from './db';
import { alerts, notificationPreferences, bandStraps, type Alert, type InsertAlert, type NotificationPreference, type InsertNotificationPreference, type BandStrap, type InsertBandStrap } from '../shared/schema';
import { desc, eq } from 'drizzle-orm';

export interface IStorage {
  createAlert(data: InsertAlert): Promise<Alert>;
  getAlerts(limit?: number): Promise<Alert[]>;
  resolveAlert(id: number): Promise<Alert | null>;
  getAlertById(id: number): Promise<Alert | null>;
  getNotificationPreferences(userId: string): Promise<NotificationPreference | null>;
  upsertNotificationPreferences(data: InsertNotificationPreference): Promise<NotificationPreference>;
  getAllNotificationPreferences(): Promise<NotificationPreference[]>;
  linkBandToPatient(data: InsertBandStrap): Promise<BandStrap>;
  getPatientByBandDeviceId(bandDeviceId: string): Promise<BandStrap | null>;
  getBandsByPatientId(patientId: string): Promise<BandStrap[]>;
  unlinkBand(bandDeviceId: string): Promise<boolean>;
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

  async linkBandToPatient(data: InsertBandStrap): Promise<BandStrap> {
    const [row] = await db.insert(bandStraps).values(data).returning();
    return row;
  }

  async getPatientByBandDeviceId(bandDeviceId: string): Promise<BandStrap | null> {
    const [row] = await db.select().from(bandStraps).where(eq(bandStraps.bandDeviceId, bandDeviceId));
    return row ?? null;
  }

  async getBandsByPatientId(patientId: string): Promise<BandStrap[]> {
    return db.select().from(bandStraps).where(eq(bandStraps.patientId, patientId));
  }

  async unlinkBand(bandDeviceId: string): Promise<boolean> {
    const result = await db.delete(bandStraps).where(eq(bandStraps.bandDeviceId, bandDeviceId));
    return (result.rowCount ?? 0) > 0;
  }
}

export class MemoryStorage implements IStorage {
  private alertId = 1;
  private preferenceId = 1;
  private alertRows: Alert[] = [];
  private preferencesByUserId = new Map<string, NotificationPreference>();

  async createAlert(data: InsertAlert): Promise<Alert> {
    const now = new Date();
    const alert: Alert = {
      id: this.alertId++,
      alertType: data.alertType,
      timestamp: now,
      confidenceScore: data.confidenceScore,
      status: data.status ?? 'Pending',
      isHighPriority: data.isHighPriority ?? false,
      patientId: data.patientId ?? null,
      roomNumber: data.roomNumber ?? null,
      bodyPosition: data.bodyPosition ?? null,
      detectionSource: data.detectionSource ?? null,
    };
    this.alertRows.push(alert);
    return alert;
  }

  async getAlerts(limit = 100): Promise<Alert[]> {
    return [...this.alertRows]
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, limit);
  }

  async resolveAlert(id: number): Promise<Alert | null> {
    const idx = this.alertRows.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    const updated: Alert = { ...this.alertRows[idx]!, status: 'Resolved' };
    this.alertRows[idx] = updated;
    return updated;
  }

  async getAlertById(id: number): Promise<Alert | null> {
    return this.alertRows.find((a) => a.id === id) ?? null;
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreference | null> {
    return this.preferencesByUserId.get(userId) ?? null;
  }

  async upsertNotificationPreferences(data: InsertNotificationPreference): Promise<NotificationPreference> {
    const now = new Date();
    const existing = this.preferencesByUserId.get(data.userId);
    if (existing) {
      const updated: NotificationPreference = {
        ...existing,
        email: data.email ?? existing.email,
        phoneNumber: data.phoneNumber ?? existing.phoneNumber,
        emailEnabled: data.emailEnabled ?? existing.emailEnabled,
        smsEnabled: data.smsEnabled ?? existing.smsEnabled,
        alertTypes: data.alertTypes ?? existing.alertTypes,
        minSeverity: data.minSeverity ?? existing.minSeverity,
        updatedAt: now,
      };
      this.preferencesByUserId.set(data.userId, updated);
      return updated;
    }

    const created: NotificationPreference = {
      id: this.preferenceId++,
      userId: data.userId,
      email: data.email ?? null,
      phoneNumber: data.phoneNumber ?? null,
      emailEnabled: data.emailEnabled ?? true,
      smsEnabled: data.smsEnabled ?? true,
      alertTypes: data.alertTypes ?? 'all',
      minSeverity: data.minSeverity ?? 'high',
      createdAt: now,
      updatedAt: now,
    };
    this.preferencesByUserId.set(data.userId, created);
    return created;
  }

  async getAllNotificationPreferences(): Promise<NotificationPreference[]> {
    return [...this.preferencesByUserId.values()];
  }

  private bandStrapId = 1;
  private bandStrapsByDeviceId = new Map<string, BandStrap>();

  async linkBandToPatient(data: InsertBandStrap): Promise<BandStrap> {
    const now = new Date();
    const row: BandStrap = {
      id: this.bandStrapId++,
      bandDeviceId: data.bandDeviceId,
      patientId: data.patientId,
      displayName: data.displayName ?? null,
      linkedAt: now,
      lastSeenAt: data.lastSeenAt ?? null,
    };
    this.bandStrapsByDeviceId.set(data.bandDeviceId, row);
    return row;
  }

  async getPatientByBandDeviceId(bandDeviceId: string): Promise<BandStrap | null> {
    return this.bandStrapsByDeviceId.get(bandDeviceId) ?? null;
  }

  async getBandsByPatientId(patientId: string): Promise<BandStrap[]> {
    return [...this.bandStrapsByDeviceId.values()].filter((b) => b.patientId === patientId);
  }

  async unlinkBand(bandDeviceId: string): Promise<boolean> {
    return this.bandStrapsByDeviceId.delete(bandDeviceId);
  }
}

let activeProvider: IStorage = new MemoryStorage();

export function setStorageProvider(provider: IStorage) {
  activeProvider = provider;
}

export const storage: IStorage = {
  createAlert: (data) => activeProvider.createAlert(data),
  getAlerts: (limit) => activeProvider.getAlerts(limit),
  resolveAlert: (id) => activeProvider.resolveAlert(id),
  getAlertById: (id) => activeProvider.getAlertById(id),
  getNotificationPreferences: (userId) => activeProvider.getNotificationPreferences(userId),
  upsertNotificationPreferences: (data) => activeProvider.upsertNotificationPreferences(data),
  getAllNotificationPreferences: () => activeProvider.getAllNotificationPreferences(),
  linkBandToPatient: (data) => activeProvider.linkBandToPatient(data),
  getPatientByBandDeviceId: (id) => activeProvider.getPatientByBandDeviceId(id),
  getBandsByPatientId: (id) => activeProvider.getBandsByPatientId(id),
  unlinkBand: (id) => activeProvider.unlinkBand(id),
};
