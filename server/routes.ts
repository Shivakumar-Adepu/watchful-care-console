import { Router, type Request, type Response } from 'express';
import { storage } from './storage';
import { insertAlertSchema } from '../shared/schema';
import { broadcastAlert, broadcastAlertResolved } from './websocket';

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
