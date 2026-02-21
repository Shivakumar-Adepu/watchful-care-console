import express from 'express';
import { createServer } from 'http';
import { router } from './routes';
import { setupWebSocket } from './websocket';
import { setupVite, serveStatic } from './vite';
import { db } from './db';
import { alerts } from '../shared/schema';
import { sql } from 'drizzle-orm';

const app = express();
app.use(express.json());

app.use(router);

const server = createServer(app);

setupWebSocket(server);

async function initDatabase() {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS alerts (
        id SERIAL PRIMARY KEY,
        alert_type TEXT NOT NULL,
        timestamp TIMESTAMP DEFAULT NOW() NOT NULL,
        confidence_score DOUBLE PRECISION NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        is_high_priority BOOLEAN NOT NULL DEFAULT FALSE,
        patient_id TEXT,
        room_number TEXT,
        body_position TEXT,
        detection_source TEXT
      )
    `);
    console.log('[DB] Alerts table ready');
  } catch (error) {
    console.error('[DB] Failed to initialize database:', error);
    process.exit(1);
  }
}

async function start() {
  await initDatabase();

  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  server.listen(5000, '0.0.0.0', () => {
    console.log(`[Server] Vitals-Vision AI running on port 5000 (${isDev ? 'development' : 'production'})`);
    console.log('[Server] API: /api/alerts, /api/health');
    console.log('[Server] WebSocket: /ws');
  });
}

start();
