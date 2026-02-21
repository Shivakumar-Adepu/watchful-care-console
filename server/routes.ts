import { Router, type Request, type Response } from 'express';
import { storage } from './storage';
import { insertAlertSchema } from '../shared/schema';
import { broadcastAlert, broadcastAlertResolved } from './websocket';
import { notifyOnAlert } from './notifications';

export const router = Router();

router.get('/api/alerts', async (_req: Request, res: Response) => {
  try {
    const limit = parseInt(String(_req.query.limit || '100'));
    const alertList = await storage.getAlerts(limit);
    res.json(alertList);
  } catch (error) {
    console.error('[API] Error fetching alerts:', error);
    res.status(500).json({ error: 'Failed to fetch alerts' });
  }
});

router.post('/api/alerts', async (req: Request, res: Response) => {
  try {
    const parsed = insertAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid alert data', details: parsed.error.flatten() });
      return;
    }

    const alert = await storage.createAlert(parsed.data);
    broadcastAlert(alert);
    notifyOnAlert(alert).catch(console.error);
    res.status(201).json(alert);
  } catch (error) {
    console.error('[API] Error creating alert:', error);
    res.status(500).json({ error: 'Failed to create alert' });
  }
});

router.patch('/api/alerts/:id/resolve', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id as string);
    if (isNaN(id)) {
      res.status(400).json({ error: 'Invalid alert ID' });
      return;
    }

    const alert = await storage.resolveAlert(id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found' });
      return;
    }

    broadcastAlertResolved(id);
    res.json(alert);
  } catch (error) {
    console.error('[API] Error resolving alert:', error);
    res.status(500).json({ error: 'Failed to resolve alert' });
  }
});

router.get('/api/notification-preferences', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.claims?.sub;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const prefs = await storage.getNotificationPreferences(userId);
    res.json(prefs || { emailEnabled: true, smsEnabled: true, alertTypes: 'all', minSeverity: 'high' });
  } catch (error) {
    console.error('[API] Error fetching notification preferences:', error);
    res.status(500).json({ error: 'Failed to fetch preferences' });
  }
});

const validSeverities = ['low', 'medium', 'high', 'critical'];
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phoneRegex = /^\+?[1-9]\d{6,14}$/;

router.post('/api/notification-preferences', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.claims?.sub;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const { email, phoneNumber, emailEnabled, smsEnabled, alertTypes, minSeverity } = req.body;

    const wantEmail = emailEnabled !== false;
    const wantSms = smsEnabled !== false;

    if (wantEmail && email && !emailRegex.test(email)) {
      res.status(400).json({ error: 'Invalid email address format' });
      return;
    }
    if (wantSms && phoneNumber && !phoneRegex.test(phoneNumber.replace(/[\s()-]/g, ''))) {
      res.status(400).json({ error: 'Invalid phone number format. Use international format like +1234567890' });
      return;
    }
    if (minSeverity && !validSeverities.includes(minSeverity)) {
      res.status(400).json({ error: 'Invalid severity level' });
      return;
    }

    const pref = await storage.upsertNotificationPreferences({
      userId,
      email: wantEmail && email ? email.trim() : null,
      phoneNumber: wantSms && phoneNumber ? phoneNumber.trim() : null,
      emailEnabled: wantEmail,
      smsEnabled: wantSms,
      alertTypes: typeof alertTypes === 'string' ? alertTypes : 'all',
      minSeverity: minSeverity || 'high',
    });

    res.json(pref);
  } catch (error) {
    console.error('[API] Error saving notification preferences:', error);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

router.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      database: 'connected',
      websocket: 'active',
      mediapipe: 'client-side',
      cocoSsd: 'client-side',
      cnnLstm: 'client-side',
    },
  });
});
