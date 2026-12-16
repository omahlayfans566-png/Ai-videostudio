import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import dotenv from 'dotenv';

import { runMigrations } from './db/migrate';
import { closeDb } from './db/database';
import { errorHandler, notFound } from './middleware/errorHandler';

import projectsRouter from './routes/projects';
import charactersRouter from './routes/characters';
import scenesRouter from './routes/scenes';
import dashboardRouter from './routes/dashboard';
import videoJobsRouter from './routes/videoJobs';
import analysisRouter from './routes/analysis';
import illustrationsRouter from './routes/illustrations';
import audioRouter from './routes/audio';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = parseInt(process.env.PORT ?? '3001', 10);
const app = express();

// ─── Security ──────────────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow images served from /uploads
  }),
);

// ─── CORS (dev: allow Vite dev server) ─────────────────────────────────────
app.use(
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// ─── Body parsing ──────────────────────────────────────────────────────────
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// ─── Logging ───────────────────────────────────────────────────────────────
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// ─── Static uploads ────────────────────────────────────────────────────────
const uploadsDir = process.env.UPLOADS_DIR
  ? path.resolve(__dirname, '../', process.env.UPLOADS_DIR)
  : path.resolve(__dirname, '../../uploads');

app.use('/uploads', express.static(uploadsDir));
app.use('/uploads/scenes', express.static(path.join(uploadsDir, 'scenes')));
app.use('/uploads/audio', express.static(path.join(uploadsDir, 'audio')));

// ─── Routes ────────────────────────────────────────────────────────────────
app.use('/api/dashboard', dashboardRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/characters', charactersRouter);
app.use('/api/scenes', scenesRouter);
app.use('/api/video-jobs', videoJobsRouter);
app.use('/api/analysis', analysisRouter);
app.use('/api/illustrations', illustrationsRouter);
app.use('/api/audio', audioRouter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', timestamp: new Date().toISOString() } });
});

// ─── Error handling ────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ─── Start ─────────────────────────────────────────────────────────────────
function start(): void {
  try {
    runMigrations();
  } catch (err) {
    console.error('[startup] Migration failed:', err);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`[server] Running on http://localhost:${PORT}`);
    console.log(`[server] API health: http://localhost:${PORT}/api/health`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[server] ERROR: Port ${PORT} is already in use.`);
      console.error(`[server] Kill the occupying process first:`);
      console.error(`[server]   netstat -ano | findstr :${PORT}  then  taskkill /F /PID <pid>`);
    } else {
      console.error('[server] Startup error:', err.message);
    }
    process.exit(1);
  });

  // Graceful shutdown
  const shutdown = () => {
    console.log('[server] Shutting down…');
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    // Force-exit after 5 s if connections don't drain
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();

export default app;
