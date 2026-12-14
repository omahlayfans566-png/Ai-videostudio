import { Router, Request, Response } from 'express';
import { getDb } from '../db/database';
import type { DashboardStats, Project } from '../types';

const router = Router();

// GET /api/dashboard
router.get('/', (_req: Request, res: Response) => {
  const db = getDb();

  const total_projects = (
    db.prepare(`SELECT COUNT(*) as count FROM projects`).get() as { count: number }
  ).count;

  const completed_videos = (
    db.prepare(`SELECT COUNT(*) as count FROM video_jobs WHERE status = 'completed'`).get() as { count: number }
  ).count;

  const processing_jobs = (
    db.prepare(`SELECT COUNT(*) as count FROM video_jobs WHERE status IN ('queued','processing')`).get() as { count: number }
  ).count;

  const total_characters = (
    db.prepare(`SELECT COUNT(*) as count FROM characters`).get() as { count: number }
  ).count;

  const recent_projects = db
    .prepare(`SELECT * FROM projects ORDER BY updated_at DESC LIMIT 5`)
    .all() as Project[];

  const stats: DashboardStats = {
    total_projects,
    completed_videos,
    processing_jobs,
    total_characters,
    recent_projects,
  };

  res.json({ success: true, data: stats });
});

export default router;
