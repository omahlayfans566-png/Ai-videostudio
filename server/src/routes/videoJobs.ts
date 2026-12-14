import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import type { VideoJob } from '../types';

const router = Router();

// GET /api/video-jobs?project_id=...
router.get('/', (req: Request, res: Response) => {
  const db = getDb();
  const { project_id } = req.query;

  if (!project_id) {
    res.status(400).json({ success: false, error: 'project_id query param is required' });
    return;
  }

  const jobs = db
    .prepare(`SELECT * FROM video_jobs WHERE project_id = ? ORDER BY created_at DESC`)
    .all(project_id) as VideoJob[];

  res.json({ success: true, data: jobs });
});

// GET /api/video-jobs/:id
router.get('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const job = db
    .prepare(`SELECT * FROM video_jobs WHERE id = ?`)
    .get(req.params.id) as VideoJob | undefined;

  if (!job) {
    res.status(404).json({ success: false, error: 'Video job not found' });
    return;
  }
  res.json({ success: true, data: job });
});

// POST /api/video-jobs  — queue a new video generation job
router.post('/', (req: Request, res: Response) => {
  const { project_id } = req.body;

  if (!project_id) {
    res.status(400).json({ success: false, error: 'project_id is required' });
    return;
  }

  const db = getDb();

  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(project_id);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  // Only one active job per project at a time
  const active = db
    .prepare(`SELECT id FROM video_jobs WHERE project_id = ? AND status IN ('queued','processing')`)
    .get(project_id);
  if (active) {
    res.status(409).json({ success: false, error: 'A video job is already active for this project' });
    return;
  }

  const id  = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO video_jobs (id, project_id, status, progress_percent, created_at, updated_at)
     VALUES (?, ?, 'queued', 0, ?, ?)`,
  ).run(id, project_id, now, now);

  const job = db.prepare(`SELECT * FROM video_jobs WHERE id = ?`).get(id) as VideoJob;
  res.status(201).json({ success: true, data: job });
});

// PATCH /api/video-jobs/:id  — update job status/progress (used by FFmpeg worker)
router.patch('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM video_jobs WHERE id = ?`)
    .get(req.params.id) as VideoJob | undefined;

  if (!existing) {
    res.status(404).json({ success: false, error: 'Video job not found' });
    return;
  }

  const fields: string[] = [];
  const values: unknown[] = [];

  const allowed = ['status', 'output_path', 'error_message', 'progress_percent', 'started_at', 'completed_at'] as const;
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(req.body[key]);
    }
  }

  if (fields.length === 0) {
    res.status(400).json({ success: false, error: 'No valid fields to update' });
    return;
  }

  values.push(req.params.id);
  db.prepare(`UPDATE video_jobs SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  const job = db.prepare(`SELECT * FROM video_jobs WHERE id = ?`).get(req.params.id) as VideoJob;
  res.json({ success: true, data: job });
});

// DELETE /api/video-jobs/:id
router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const result = db.prepare(`DELETE FROM video_jobs WHERE id = ?`).run(req.params.id);
  if (result.changes === 0) {
    res.status(404).json({ success: false, error: 'Video job not found' });
    return;
  }
  res.json({ success: true, data: { id: req.params.id } });
});

export default router;
