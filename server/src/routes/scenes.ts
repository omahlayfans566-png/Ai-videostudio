import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import type { Scene, CreateSceneInput } from '../types';

const router = Router();

// ─── IMPORTANT: specific routes MUST come before /:id ────────────────────────

// GET /api/scenes?project_id=...
router.get('/', (req: Request, res: Response) => {
  const db = getDb();
  const { project_id } = req.query;

  if (!project_id) {
    res.status(400).json({ success: false, error: 'project_id query param is required' });
    return;
  }

  const scenes = db
    .prepare(`SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_order`)
    .all(project_id) as Scene[];

  res.json({ success: true, data: scenes });
});

// POST /api/scenes
router.post('/', (req: Request, res: Response) => {
  const { project_id, scene_order, narration_text, image_prompt }: CreateSceneInput = req.body;

  if (!project_id || !narration_text || scene_order === undefined) {
    res.status(400).json({
      success: false,
      error: 'project_id, scene_order and narration_text are required',
    });
    return;
  }

  const db = getDb();

  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(project_id);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO scenes
       (id, project_id, scene_order, narration_text, image_prompt, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, project_id, scene_order, narration_text, image_prompt ?? null, now, now);

  const scene = db.prepare(`SELECT * FROM scenes WHERE id = ?`).get(id) as Scene;
  res.status(201).json({ success: true, data: scene });
});

// POST /api/scenes/bulk — create multiple scenes in one request (used by auto-split)
router.post('/bulk', (req: Request, res: Response) => {
  const { project_id, scenes } = req.body as {
    project_id: string;
    scenes: Array<{ scene_order: number; narration_text: string; image_prompt?: string }>;
  };

  if (!project_id || !Array.isArray(scenes) || scenes.length === 0) {
    res.status(400).json({
      success: false,
      error: 'project_id and a non-empty scenes array are required',
    });
    return;
  }

  const db = getDb();

  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(project_id);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO scenes
       (id, project_id, scene_order, narration_text, image_prompt, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  const created = db.transaction(() =>
    scenes.map(s => {
      const id = uuidv4();
      insert.run(id, project_id, s.scene_order, s.narration_text, s.image_prompt ?? null, now, now);
      return db.prepare(`SELECT * FROM scenes WHERE id = ?`).get(id) as Scene;
    })
  )();

  res.status(201).json({ success: true, data: created });
});

// PATCH /api/scenes/reorder — batch update scene_order
router.patch('/reorder', (req: Request, res: Response) => {
  const { project_id, order } = req.body as {
    project_id: string;
    order: Array<{ id: string; scene_order: number }>;
  };

  if (!project_id || !Array.isArray(order) || order.length === 0) {
    res.status(400).json({ success: false, error: 'project_id and order array are required' });
    return;
  }

  const db = getDb();
  const setStmt = db.prepare(
    `UPDATE scenes SET scene_order = ? WHERE id = ? AND project_id = ?`,
  );

  db.transaction(() => {
    // Phase 1: set high temporary values to avoid UNIQUE(project_id, scene_order) collisions
    order.forEach(({ id }, i) => {
      setStmt.run(100000 + i, id, project_id);
    });
    // Phase 2: set the actual final values
    order.forEach(({ id, scene_order }) => {
      setStmt.run(scene_order, id, project_id);
    });
  })();

  const scenes = db
    .prepare(`SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_order`)
    .all(project_id) as Scene[];

  res.json({ success: true, data: scenes });
});

// ─── Parameterized routes (:id must come last) ────────────────────────────────

// GET /api/scenes/:id
router.get('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const scene = db
    .prepare(`SELECT * FROM scenes WHERE id = ?`)
    .get(req.params.id) as Scene | undefined;

  if (!scene) {
    res.status(404).json({ success: false, error: 'Scene not found' });
    return;
  }
  res.json({ success: true, data: scene });
});

// PATCH /api/scenes/:id
router.patch('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM scenes WHERE id = ?`)
    .get(req.params.id) as Scene | undefined;

  if (!existing) {
    res.status(404).json({ success: false, error: 'Scene not found' });
    return;
  }

  const fields: string[] = [];
  const values: unknown[] = [];

  const allowed: (keyof Scene)[] = [
    'scene_order', 'narration_text', 'image_prompt',
    'image_path', 'audio_path', 'duration_seconds', 'status',
  ];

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
  db.prepare(`UPDATE scenes SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  const scene = db
    .prepare(`SELECT * FROM scenes WHERE id = ?`)
    .get(req.params.id) as Scene;

  res.json({ success: true, data: scene });
});

// DELETE /api/scenes/:id
router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const result = db.prepare(`DELETE FROM scenes WHERE id = ?`).run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ success: false, error: 'Scene not found' });
    return;
  }
  res.json({ success: true, data: { id: req.params.id } });
});

export default router;
