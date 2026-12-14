import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDb } from '../db/database';
import {
  updateBibleFields, saveReferenceImage, approveReferenceImage,
  revokeApproval, markGenerating, markGenerationFailed,
  buildReferencePortraitPrompt, getCharacter, getCharactersByProject,
} from '../services/characterBible';
import { getImageGenProvider } from '../services/providers/imageGen';
import { createJob, completeJob, failJob } from '../services/jobs';
import type { Character, CreateCharacterInput } from '../types';

const router = Router();

// ── Upload directory ──────────────────────────────────────────────────────────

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
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    allowed.includes(ext) ? cb(null, true) : cb(new Error('Only JPG, PNG and WebP allowed'));
  },
});

// ── List / get ────────────────────────────────────────────────────────────────

router.get('/', (req: Request, res: Response) => {
  const { project_id } = req.query;
  const characters = project_id
    ? getCharactersByProject(project_id as string)
    : (getDb().prepare(`SELECT * FROM characters ORDER BY name`).all() as Character[]);
  res.json({ success: true, data: characters });
});

router.get('/:id', (req: Request, res: Response) => {
  const ch = getCharacter(req.params.id);
  if (!ch) { res.status(404).json({ success: false, error: 'Character not found' }); return; }
  res.json({ success: true, data: ch });
});

// ── Create ────────────────────────────────────────────────────────────────────

router.post('/', upload.single('reference_image'), (req: Request, res: Response) => {
  const { project_id, name, description, appearance_notes }: CreateCharacterInput = req.body;
  if (!project_id || !name) {
    res.status(400).json({ success: false, error: 'project_id and name are required' });
    return;
  }

  const db = getDb();
  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(project_id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const id = uuidv4();
  const now = new Date().toISOString();
  const imagePath = req.file ? req.file.filename : null;

  db.prepare(`
    INSERT INTO characters
      (id, project_id, name, description, reference_image_path, appearance_notes,
       source, reference_image_approved, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?, ?)
  `).run(id, project_id, name.trim(), description ?? null, imagePath,
    appearance_notes ?? null, imagePath ? 1 : 0, now, now);

  const character = getCharacter(id)!;
  res.status(201).json({ success: true, data: character });
});

// ── Update Character Bible fields (JSON PATCH, no file) ───────────────────────

router.patch('/:id', upload.single('reference_image'), (req: Request, res: Response) => {
  const db = getDb();
  const existing = getCharacter(req.params.id);
  if (!existing) { res.status(404).json({ success: false, error: 'Character not found' }); return; }

  // Handle user-uploaded reference image replacement
  if (req.file) {
    if (existing.reference_image_approved) {
      // User explicitly uploaded a new file — treat as a confirmed replace.
      if (existing.reference_image_path) {
        const old = path.join(UPLOADS_DIR, existing.reference_image_path);
        if (fs.existsSync(old)) fs.unlinkSync(old);
      }
    } else if (existing.reference_image_path) {
      const old = path.join(UPLOADS_DIR, existing.reference_image_path);
      if (fs.existsSync(old)) fs.unlinkSync(old);
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE characters SET
        reference_image_path     = ?,
        reference_image_status   = 'ready',
        reference_image_provider = 'user_upload',
        reference_image_approved = 1,
        source                   = 'user',
        updated_at               = ?
      WHERE id = ?
    `).run(req.file.filename, now, req.params.id);
  }

  // Handle Bible field updates (JSON body)
  const bibleFields = [
    'name', 'description', 'appearance_notes', 'age', 'skin_tone', 'facial_features',
    'hair', 'eyes', 'body', 'clothing', 'distinguishing_marks', 'personality',
    'voice_hint', 'visual_description',
  ];
  const hasBodyFields = bibleFields.some(f => req.body[f] !== undefined);

  if (hasBodyFields) {
    try {
      updateBibleFields(req.params.id, req.body);
    } catch (e) {
      res.status(400).json({ success: false, error: (e as Error).message });
      return;
    }
  }

  if (!req.file && !hasBodyFields) {
    res.status(400).json({ success: false, error: 'No valid fields to update' });
    return;
  }

  const updated = getCharacter(req.params.id)!;
  res.json({ success: true, data: updated });
});

// ── Delete ────────────────────────────────────────────────────────────────────

router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  const existing = getCharacter(req.params.id);
  if (!existing) { res.status(404).json({ success: false, error: 'Character not found' }); return; }

  if (existing.reference_image_path) {
    const imgPath = path.join(UPLOADS_DIR, existing.reference_image_path);
    if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath);
  }

  db.prepare(`DELETE FROM characters WHERE id = ?`).run(req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});

// ── AI Reference image generation ─────────────────────────────────────────────

/**
 * POST /api/characters/:id/generate-image
 *
 * Generates a reference portrait using the configured image provider.
 * Body (optional):
 *   force_replace: boolean — required when character has an approved image
 */
router.post('/:id/generate-image', async (req: Request, res: Response) => {
  const ch = getCharacter(req.params.id);
  if (!ch) { res.status(404).json({ success: false, error: 'Character not found' }); return; }

  if (ch.reference_image_approved && !req.body.force_replace) {
    res.status(409).json({
      success: false,
      error: 'Character already has an approved reference image. Send force_replace:true to regenerate.',
    });
    return;
  }

  const provider = getImageGenProvider();
  if (!provider.configured) {
    res.status(503).json({
      success: false,
      error: provider.notConfiguredReason ?? 'Image generation provider is not configured.',
      hint: 'Add CF_ACCOUNT_ID and CF_API_TOKEN to server/.env',
    });
    return;
  }

  // Retrieve art style from project
  const db = getDb();
  const project = db.prepare(`SELECT style FROM projects WHERE id = ?`).get(ch.project_id) as { style: string } | undefined;
  const artStyle = project?.style ?? 'illustrated';

  const prompt = buildReferencePortraitPrompt(ch, artStyle);

  // Deterministic seed per character for consistency across regenerations
  const seed = hashStrToSeed(`${ch.project_id}:${ch.name}`);

  const job = createJob(ch.project_id, 'characters');
  markGenerating(ch.id);

  try {
    const result = await provider.generateImage({
      prompt,
      width: 768,
      height: 1024,
      seed,
      label: `character:${ch.name}`,
    });

    const updated = saveReferenceImage({
      characterId: ch.id,
      imageBuffer: result.buffer,
      ext: result.ext,
      provider: result.provider,
      genMeta: {
        ...result.meta,
        seed,
        consistency_note: provider.consistencyNote,
      },
      approve: false, // user must explicitly approve
    }, req.body.force_replace === true);

    completeJob(job.id, {
      character_id: ch.id,
      filename: updated.reference_image_path,
      provider: result.provider,
      model: result.model,
      cost_neurons: result.cost,
    });

    res.json({
      success: true,
      data: updated,
      consistency_note: provider.consistencyNote,
    });
  } catch (e) {
    const message = (e as Error).message;
    markGenerationFailed(ch.id);
    failJob(job.id, message);
    res.status(502).json({ success: false, error: `Image generation failed: ${message}` });
  }
});

/**
 * POST /api/characters/:id/approve-image
 * Marks the current reference image as approved.
 */
router.post('/:id/approve-image', (req: Request, res: Response) => {
  try {
    const updated = approveReferenceImage(req.params.id);
    res.json({ success: true, data: updated });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
  }
});

/**
 * POST /api/characters/:id/revoke-approval
 * Removes the approval flag so the image can be replaced.
 */
router.post('/:id/revoke-approval', (req: Request, res: Response) => {
  try {
    const updated = revokeApproval(req.params.id);
    res.json({ success: true, data: updated });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
  }
});

// ── Provider info ─────────────────────────────────────────────────────────────

router.get('/image-provider/status', (_req: Request, res: Response) => {
  const p = getImageGenProvider();
  res.json({
    success: true,
    data: {
      name: p.name,
      configured: p.configured,
      notConfiguredReason: p.notConfiguredReason ?? null,
      consistencyNote: p.consistencyNote,
      freeQuotaNote: 'Cloudflare Workers AI: 10,000 Neurons/day free (~173 images at 1024px). Resets 00:00 UTC.',
    },
  });
});

export default router;

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Deterministic integer seed from a string — not cryptographic, just consistent. */
function hashStrToSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h % 2147483647;
}
