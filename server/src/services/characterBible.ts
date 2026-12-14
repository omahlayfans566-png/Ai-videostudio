/**
 * Character Bible service (Milestone 4).
 *
 * Responsibilities:
 *  - Build the canonical consistency prompt block for a character.
 *    This block is injected into every image-generation request that
 *    involves the character (scenes as well as reference portraits).
 *  - Save a generated reference image to disk and update the DB row.
 *  - Expose CRUD for all Character Bible fields (age, skin_tone, etc.).
 *  - Protect user-approved images from silent replacement.
 */

import path from 'path';
import fs   from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getDb }         from '../db/database';
import type { Character } from '../types';

// ─── Upload directory ─────────────────────────────────────────────────────────

function uploadsDir(): string {
  const base = process.env.UPLOADS_DIR
    ? path.resolve(process.cwd(), process.env.UPLOADS_DIR)
    : path.resolve(process.cwd(), '../uploads');
  return path.join(base, 'characters');
}

// ─── Consistency prompt builder ───────────────────────────────────────────────

/**
 * Returns the canonical Character Bible prompt block used by every image
 * generation request that involves this character.
 *
 * The block is designed to be prepended to a scene image prompt or used
 * standalone for a reference portrait prompt.
 *
 * Example output (single-line, no newlines, safe for FLUX/SD prompts):
 *   "Old Thomas (male, late 60s, weathered tan skin, deep wrinkles, kind eyes,
 *    thick white beard, short white hair, warm blue eyes, sturdy build,
 *    heavy wool fisherman sweater, dark trousers, scar on left knuckles)"
 */
export function buildCharacterConsistencyBlock(c: Character): string {
  const parts: string[] = [];

  if (c.age)                 parts.push(c.age);
  if (c.skin_tone)           parts.push(`${c.skin_tone} skin`);
  if (c.facial_features)     parts.push(c.facial_features);
  if (c.hair)                parts.push(c.hair);
  if (c.eyes)                parts.push(`${c.eyes} eyes`);
  if (c.body)                parts.push(c.body);
  if (c.clothing)            parts.push(c.clothing);
  if (c.distinguishing_marks) parts.push(c.distinguishing_marks);

  return parts.length
    ? `${c.name} (${parts.join(', ')})`
    : c.name;
}

/**
 * Builds the full reference-portrait prompt for a character.
 * Used when generating the character's reference image.
 */
export function buildReferencePortraitPrompt(c: Character, artStyle: string): string {
  const block = buildCharacterConsistencyBlock(c);
  const personality = c.personality ? `Personality: ${c.personality}.` : '';

  return [
    `${artStyle} art style.`,
    `Character reference portrait of ${block}.`,
    personality,
    'Full body reference sheet, neutral background, front-facing, clear character design.',
    'High detail, consistent character appearance, no background clutter.',
    'Cinematic illustrated quality.',
  ].filter(Boolean).join(' ');
}

// ─── Database helpers ─────────────────────────────────────────────────────────

export function getCharacter(id: string): Character | undefined {
  return getDb().prepare(`SELECT * FROM characters WHERE id = ?`).get(id) as Character | undefined;
}

export function getCharactersByProject(projectId: string): Character[] {
  return getDb()
    .prepare(`SELECT * FROM characters WHERE project_id = ? ORDER BY name`)
    .all(projectId) as Character[];
}

export interface BibleUpdateFields {
  name?: string;
  description?: string;
  appearance_notes?: string;
  age?: string;
  skin_tone?: string;
  facial_features?: string;
  hair?: string;
  eyes?: string;
  body?: string;
  clothing?: string;
  distinguishing_marks?: string;
  personality?: string;
  voice_hint?: string;
  visual_description?: string;
}

export function updateBibleFields(characterId: string, fields: BibleUpdateFields): Character {
  const db  = getDb();
  const now = new Date().toISOString();
  const existing = getCharacter(characterId);
  if (!existing) throw new Error('Character not found.');

  const cols: string[] = [];
  const vals: unknown[] = [];

  const allowed: (keyof BibleUpdateFields)[] = [
    'name', 'description', 'appearance_notes', 'age', 'skin_tone', 'facial_features',
    'hair', 'eyes', 'body', 'clothing', 'distinguishing_marks', 'personality',
    'voice_hint', 'visual_description',
  ];

  for (const key of allowed) {
    if (fields[key] !== undefined) {
      cols.push(`${key} = ?`);
      vals.push(fields[key]);
    }
  }

  if (cols.length === 0) return existing;

  // If appearance fields changed, rebuild visual_description unless it was
  // explicitly provided by the caller.
  if (fields.visual_description === undefined) {
    const merged: Character = {
      ...existing,
      ...(fields as Partial<Character>),
    };
    const rebuilt = buildCharacterConsistencyBlock(merged);
    cols.push('visual_description = ?');
    vals.push(rebuilt);
  }

  vals.push(now, characterId);
  db.prepare(`UPDATE characters SET ${cols.join(', ')}, updated_at = ? WHERE id = ?`).run(...vals);

  return getCharacter(characterId)!;
}

// ─── Reference image storage ──────────────────────────────────────────────────

export interface SaveReferenceImageOptions {
  characterId: string;
  imageBuffer: Buffer;
  ext: string;
  provider: string;
  genMeta: Record<string, unknown>;
  /** If true, marks the image as approved immediately (e.g. user upload). */
  approve?: boolean;
}

/**
 * Saves a generated/uploaded reference image to disk and updates the character row.
 *
 * Rules:
 *  - If the character already has an APPROVED image (reference_image_approved = 1),
 *    this function throws unless `forceReplace` is true. The route layer sets
 *    forceReplace only when the user explicitly confirms replacement.
 *  - Previous unapproved generated images are deleted from disk on replacement.
 *  - User-uploaded images are never automatically deleted by this function.
 */
export function saveReferenceImage(
  opts: SaveReferenceImageOptions,
  forceReplace = false,
): Character {
  const db  = getDb();
  const now = new Date().toISOString();

  const ch = getCharacter(opts.characterId);
  if (!ch) throw new Error('Character not found.');

  // Guard: do not silently overwrite an approved image.
  if (ch.reference_image_approved && !forceReplace) {
    throw new Error(
      'This character already has an approved reference image. ' +
      'Set forceReplace=true to replace it after user confirmation.',
    );
  }

  const dir = uploadsDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  // Remove previous AI-generated image (not user uploads — source check).
  if (ch.reference_image_path && ch.source === 'ai') {
    const old = path.join(dir, ch.reference_image_path);
    if (fs.existsSync(old)) {
      try { fs.unlinkSync(old); } catch { /* ignore if already gone */ }
    }
  }

  const filename = `${uuidv4()}.${opts.ext}`;
  fs.writeFileSync(path.join(dir, filename), opts.imageBuffer);

  db.prepare(`
    UPDATE characters SET
      reference_image_path     = ?,
      reference_image_status   = 'ready',
      reference_image_provider = ?,
      reference_image_gen_meta = ?,
      reference_image_approved = ?,
      updated_at               = ?
    WHERE id = ?
  `).run(
    filename,
    opts.provider,
    JSON.stringify(opts.genMeta),
    opts.approve ? 1 : 0,
    now,
    opts.characterId,
  );

  return getCharacter(opts.characterId)!;
}

export function approveReferenceImage(characterId: string): Character {
  const db  = getDb();
  const now = new Date().toISOString();
  const ch  = getCharacter(characterId);
  if (!ch) throw new Error('Character not found.');
  if (!ch.reference_image_path) {
    throw new Error('No reference image to approve.');
  }
  db.prepare(
    `UPDATE characters SET reference_image_approved = 1, updated_at = ? WHERE id = ?`,
  ).run(now, characterId);
  return getCharacter(characterId)!;
}

export function revokeApproval(characterId: string): Character {
  const db  = getDb();
  const now = new Date().toISOString();
  const ch  = getCharacter(characterId);
  if (!ch) throw new Error('Character not found.');
  db.prepare(
    `UPDATE characters SET reference_image_approved = 0, updated_at = ? WHERE id = ?`,
  ).run(now, characterId);
  return getCharacter(characterId)!;
}

export function markGenerating(characterId: string): void {
  const db  = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters SET reference_image_status = 'generating', updated_at = ? WHERE id = ?`,
  ).run(now, characterId);
}

export function markGenerationFailed(characterId: string): void {
  const db  = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters SET reference_image_status = 'failed', updated_at = ? WHERE id = ?`,
  ).run(now, characterId);
}
