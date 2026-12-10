import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';

import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createLeaveRouter } from './modules/leave/leave.routes.js';
import { createPayrollRouter } from './modules/payroll/payroll.routes.js';
import { createCoachesRouter } from './modules/coaches/coaches.routes.js';
import { createSessionsRouter } from './modules/sessions/sessions.routes.js';
import { createAttendanceRouter } from './modules/attendance/attendance.routes.js';
import { createFeesRouter } from './modules/fees/fees.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createActivityRouter } from './modules/activity/activity.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createProfileRouter } from './modules/profile/profile.routes.js';
import { createPlayersRouter } from './modules/players/players.routes.js';

dotenv.config({ path: process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url)) });

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('Set JWT_SECRET to a random value of at least 32 characters in the project .env file.');
}

const app = express();
const prisma = new PrismaClient();
const port = Number(process.env.PORT ?? 4000);

const allowedOrigins = new Set([process.env.CLIENT_ORIGIN ?? 'http://localhost:5173']);
if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:5173');
  allowedOrigins.add('http://127.0.0.1:5173');
}
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser(process.env.COOKIE_SECRET));

const uploadsDir = fileURLToPath(new URL('../uploads', import.meta.url));
app.use('/api/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(uploadsDir));

// Register API routers
app.use('/api/auth', createAuthRouter(prisma));
app.use('/api/leave', createLeaveRouter(prisma));
app.use('/api/payroll', createPayrollRouter(prisma));
app.use('/api/notifications', createNotificationsRouter(prisma));
app.use('/api/profile', createProfileRouter(prisma));
app.use('/api/coaches', createCoachesRouter(prisma));
app.use('/api/players', createPlayersRouter(prisma));
app.use('/api/sessions', createSessionsRouter(prisma));
app.use('/api/attendance', createAttendanceRouter(prisma));
app.use('/api/fees', createFeesRouter(prisma));
app.use('/api/activity-logs', createActivityRouter(prisma));
app.use('/api/analytics', createAnalyticsRouter(prisma));

app.get('/api/health', async (_req, res, next) => {
  try {
    let dbStatus = 'disconnected';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch {
      dbStatus = 'store-fallback';
    }
    res.json({ ok: true, database: dbStatus, timestamp: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: error.message || 'An unexpected error occurred.' } });
});

const server = app.listen(port, () => console.log(`API listening on http://localhost:${port}`));

async function shutdown() {
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
