import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { router } from './routes';
import { setupWebSocket } from './websocket';
import { setupVite, serveStatic } from './vite';
import { setupAuth, registerAuthRoutes } from './replit_integrations/auth';
import { db } from './db';
import { alerts } from '../shared/schema';
import { sql } from 'drizzle-orm';
import { DatabaseStorage, MemoryStorage, setStorageProvider } from './storage';

const app = express();
app.use(express.json());

const server = createServer(app);

setupWebSocket(server);

function isTruthyEnv(value: string | undefined): boolean {
  if (!value) return false;
  return ['1', 'true', 'yes', 'y', 'on'].includes(value.toLowerCase());
}

async function initDatabase(): Promise<boolean> {
  try {
    if (!process.env.DATABASE_URL) {
      console.warn('[DB] DATABASE_URL not set. Skipping database initialization.');
      return false;
    }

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
    await db.execute(sql`
      CREATE EXTENSION IF NOT EXISTS pgcrypto
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR UNIQUE,
        first_name VARCHAR,
        last_name VARCHAR,
        profile_image_url VARCHAR,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS sessions (
        sid VARCHAR PRIMARY KEY,
        sess JSONB NOT NULL,
        expire TIMESTAMP NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON sessions (expire)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS notification_preferences (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT,
        phone_number TEXT,
        email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        sms_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        alert_types TEXT NOT NULL DEFAULT 'all',
        min_severity TEXT NOT NULL DEFAULT 'high',
        created_at TIMESTAMP DEFAULT NOW() NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW() NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS band_straps (
        id SERIAL PRIMARY KEY,
        band_device_id TEXT NOT NULL UNIQUE,
        patient_id TEXT NOT NULL,
        display_name TEXT,
        linked_at TIMESTAMP DEFAULT NOW() NOT NULL,
        last_seen_at TIMESTAMP
      )
    `);
    console.log('[DB] All tables ready (alerts, users, sessions, notification_preferences, band_straps)');
    return true;
  } catch (error) {
    console.error('[DB] Failed to initialize database:', error);
    return false;
  }
}

async function start() {
  const allowNoDb = isTruthyEnv(process.env.ALLOW_NO_DB) || process.env.NODE_ENV !== 'production';

  const dbReady = await initDatabase();
  app.locals.dbReady = dbReady;

  if (dbReady) {
    setStorageProvider(new DatabaseStorage());
  } else {
    setStorageProvider(new MemoryStorage());
    if (!allowNoDb) {
      console.error('[Server] Database is required (set ALLOW_NO_DB=true to run without it).');
      process.exit(1);
    }
    console.warn('[Server] Running without database. Alerts will be stored in memory only.');
  }

  let authEnabled = false;
  if (dbReady && process.env.REPL_ID && process.env.SESSION_SECRET) {
    try {
      await setupAuth(app);
      registerAuthRoutes(app);
      authEnabled = true;
    } catch (error) {
      console.warn('[Auth] Failed to initialize auth. Continuing without auth.', error);
    }
  } else {
    console.warn('[Auth] Auth disabled (missing DB or REPL_ID/SESSION_SECRET).');
  }
  app.locals.authEnabled = authEnabled;

  app.use(router);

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
