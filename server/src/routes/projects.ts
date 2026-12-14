import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import type { Project, CreateProjectInput, UpdateProjectInput } from '../types';

const router = Router();

// GET /api/projects
router.get('/', (_req: Request, res: Response) => {
  const db = getDb();
  const projects = db
    .prepare(
      `SELECT * FROM projects ORDER BY updated_at DESC`,
    )
    .all() as Project[];

  res.json({ success: true, data: projects });
});

// GET /api/projects/:id
router.get('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const project = db
    .prepare(`SELECT * FROM projects WHERE id = ?`)
    .get(req.params.id) as Project | undefined;

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }
  res.json({ success: true, data: project });
});

// POST /api/projects
router.post('/', (req: Request, res: Response) => {
  const { title, description, story_text, style }: CreateProjectInput = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '') {
    res.status(400).json({ success: false, error: 'title is required' });
    return;
  }

  const db = getDb();
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO projects (id, title, description, story_text, style, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, title.trim(), description ?? null, story_text ?? null, style ?? 'illustrated', now, now);

  const project = db
    .prepare(`SELECT * FROM projects WHERE id = ?`)
    .get(id) as Project;

  res.status(201).json({ success: true, data: project });
});

// PATCH /api/projects/:id
router.patch('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM projects WHERE id = ?`)
    .get(req.params.id) as Project | undefined;

  if (!existing) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const updates: UpdateProjectInput = req.body;
  const fields: string[] = [];
  const values: unknown[] = [];

  if (updates.title !== undefined) { fields.push('title = ?'); values.push(updates.title); }
  if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
  if (updates.story_text !== undefined) { fields.push('story_text = ?'); values.push(updates.story_text); }
  if (updates.style !== undefined) { fields.push('style = ?'); values.push(updates.style); }
  if (updates.status !== undefined) { fields.push('status = ?'); values.push(updates.status); }
  if (updates.target_duration_seconds !== undefined) {
    fields.push('target_duration_seconds = ?'); values.push(updates.target_duration_seconds);
  }
  if (updates.audio_mode !== undefined) { fields.push('audio_mode = ?'); values.push(updates.audio_mode); }

  if (fields.length === 0) {
    res.status(400).json({ success: false, error: 'No valid fields to update' });
    return;
  }

  values.push(req.params.id);
  db.prepare(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  const project = db
    .prepare(`SELECT * FROM projects WHERE id = ?`)
    .get(req.params.id) as Project;

  res.json({ success: true, data: project });
});

// DELETE /api/projects/:id
router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const result = db
    .prepare(`DELETE FROM projects WHERE id = ?`)
    .run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }
  res.json({ success: true, data: { id: req.params.id } });
});

export default router;
