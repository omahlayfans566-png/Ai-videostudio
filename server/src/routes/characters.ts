import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDb } from '../db/database';
import type { Character, CreateCharacterInput } from '../types';

const router = Router();

// Configure multer for character reference image uploads
const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(__dirname, '../../', process.env.UPLOADS_DIR, 'characters')
  : path.resolve(__dirname, '../../../uploads/characters');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG and WebP images are allowed'));
    }
  },
});

// GET /api/characters?project_id=...
router.get('/', (req: Request, res: Response) => {
  const db = getDb();
  const { project_id } = req.query;

  const characters = project_id
    ? (db
        .prepare(`SELECT * FROM characters WHERE project_id = ? ORDER BY name`)
        .all(project_id) as Character[])
    : (db
        .prepare(`SELECT * FROM characters ORDER BY name`)
        .all() as Character[]);

  res.json({ success: true, data: characters });
});

// GET /api/characters/:id
router.get('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const character = db
    .prepare(`SELECT * FROM characters WHERE id = ?`)
    .get(req.params.id) as Character | undefined;

  if (!character) {
    res.status(404).json({ success: false, error: 'Character not found' });
    return;
  }
  res.json({ success: true, data: character });
});

// POST /api/characters  (supports optional reference image)
router.post('/', upload.single('reference_image'), (req: Request, res: Response) => {
  const { project_id, name, description, appearance_notes }: CreateCharacterInput = req.body;

  if (!project_id || !name) {
    res.status(400).json({ success: false, error: 'project_id and name are required' });
    return;
  }

  const db = getDb();

  // Verify project exists
  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(project_id);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const id = uuidv4();
  const now = new Date().toISOString();
  const imagePath = req.file ? req.file.filename : null;

  db.prepare(
    `INSERT INTO characters
       (id, project_id, name, description, reference_image_path, appearance_notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, project_id, name.trim(), description ?? null, imagePath, appearance_notes ?? null, now, now);

  const character = db
    .prepare(`SELECT * FROM characters WHERE id = ?`)
    .get(id) as Character;

  res.status(201).json({ success: true, data: character });
});

// PATCH /api/characters/:id  (supports reference image replacement)
router.patch('/:id', upload.single('reference_image'), (req: Request, res: Response) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM characters WHERE id = ?`)
    .get(req.params.id) as Character | undefined;

  if (!existing) {
    res.status(404).json({ success: false, error: 'Character not found' });
    return;
  }

  const fields: string[] = [];
  const values: unknown[] = [];

  if (req.body.name) { fields.push('name = ?'); values.push(req.body.name); }
  if (req.body.description !== undefined) { fields.push('description = ?'); values.push(req.body.description); }
  if (req.body.appearance_notes !== undefined) { fields.push('appearance_notes = ?'); values.push(req.body.appearance_notes); }

  if (req.file) {
    // Remove old reference image if present
    if (existing.reference_image_path) {
      const oldPath = path.join(UPLOADS_DIR, existing.reference_image_path);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    fields.push('reference_image_path = ?');
    values.push(req.file.filename);
  }

  if (fields.length === 0) {
    res.status(400).json({ success: false, error: 'No valid fields to update' });
    return;
  }

  values.push(req.params.id);
  db.prepare(`UPDATE characters SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  const character = db
    .prepare(`SELECT * FROM characters WHERE id = ?`)
    .get(req.params.id) as Character;

  res.json({ success: true, data: character });
});

// DELETE /api/characters/:id
router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM characters WHERE id = ?`)
    .get(req.params.id) as Character | undefined;

  if (!existing) {
    res.status(404).json({ success: false, error: 'Character not found' });
    return;
  }

  // Clean up reference image
  if (existing.reference_image_path) {
    const imgPath = path.join(UPLOADS_DIR, existing.reference_image_path);
    if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath);
  }

  db.prepare(`DELETE FROM characters WHERE id = ?`).run(req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});

export default router;
