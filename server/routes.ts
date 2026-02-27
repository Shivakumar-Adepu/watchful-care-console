import { Router, type Request, type Response } from 'express';
import { storage } from './storage';
import { insertAlertSchema, insertBandStrapSchema } from '../shared/schema';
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

// --- Band strap integration: detect which patient is wearing a band ---
router.post('/api/band-straps', async (req: Request, res: Response) => {
  try {
    const parsed = insertBandStrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid band strap data', details: parsed.error.flatten() });
      return;
    }
    const band = await storage.linkBandToPatient(parsed.data);
    res.status(201).json(band);
  } catch (error: any) {
    if (error?.code === '23505') {
      res.status(409).json({ error: 'This band is already linked to a patient' });
      return;
    }
    console.error('[API] Error linking band to patient:', error);
    res.status(500).json({ error: 'Failed to link band' });
  }
});

router.get('/api/band-straps/detect/:bandDeviceId', async (req: Request, res: Response) => {
  try {
    const bandDeviceId = req.params.bandDeviceId;
    const band = await storage.getPatientByBandDeviceId(bandDeviceId);
    if (!band) {
      res.status(404).json({ error: 'Band not found or not linked to a patient' });
      return;
    }
    res.json({ patientId: band.patientId, displayName: band.displayName, linkedAt: band.linkedAt });
  } catch (error) {
    console.error('[API] Error detecting patient by band:', error);
    res.status(500).json({ error: 'Failed to detect patient' });
  }
});

router.get('/api/band-straps/patient/:patientId', async (req: Request, res: Response) => {
  try {
    const patientId = req.params.patientId;
    const bands = await storage.getBandsByPatientId(patientId);
    res.json(bands);
  } catch (error) {
    console.error('[API] Error fetching bands for patient:', error);
    res.status(500).json({ error: 'Failed to fetch bands' });
  }
});

router.delete('/api/band-straps/:bandDeviceId', async (req: Request, res: Response) => {
  try {
    const bandDeviceId = req.params.bandDeviceId;
    const removed = await storage.unlinkBand(bandDeviceId);
    if (!removed) {
      res.status(404).json({ error: 'Band not found' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    console.error('[API] Error unlinking band:', error);
    res.status(500).json({ error: 'Failed to unlink band' });
  }
});

router.get('/api/health', (_req: Request, res: Response) => {
  const dbReady = Boolean((_req.app.locals as any)?.dbReady);
  const authEnabled = Boolean((_req.app.locals as any)?.authEnabled);
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      database: dbReady ? 'connected' : 'disconnected',
      auth: authEnabled ? 'enabled' : 'disabled',
      websocket: 'active',
      mediapipe: 'client-side',
      cocoSsd: 'client-side',
      cnnLstm: 'client-side',
      bandStrap: 'enabled',
    },
  });
});
