/**
 * Scene Illustration Service — Milestone 5.
 *
 * Builds image prompts by combining:
 *   1. The scene's AI-generated image_prompt (Gemini-produced)
 *   2. Character Bible consistency blocks for every character in the scene
 *   3. Art style from the project
 *   4. Scene mood and camera notes from the storyboard
 *
 * Character consistency is enforced textually — the same Character Bible
 * description is injected verbatim into every scene prompt that includes
 * that character. FLUX.1 [schnell] has no image-reference input; this is
 * the best consistency mechanism available on the free tier.
 *
 * Processing is sequential (one scene at a time) to:
 *   - Respect the 10,000 Neurons/day free quota
 *   - Stay within the 8 GB RAM constraint on the development machine
 *   - Allow progress reporting after each individual scene
 */

import path from 'path';
import fs   from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import { getImageGenProvider } from './providers/imageGen';
import { buildCharacterConsistencyBlock, getCharactersByProject } from './characterBible';
import type { Scene, Character } from '../types';

// ─── Upload directory ─────────────────────────────────────────────────────────

function scenesUploadDir(): string {
  const base = process.env.UPLOADS_DIR
    ? path.resolve(process.cwd(), process.env.UPLOADS_DIR)
    : path.resolve(process.cwd(), '../uploads');
  const dir = path.join(base, 'scenes');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ─── Prompt builder ───────────────────────────────────────────────────────────

/**
 * Builds the full image-generation prompt for a scene.
 *
 * Structure:
 *   "[art style] art style. [scene visual description]. [image prompt].
 *    Characters present: [Character Bible block 1], [Character Bible block 2].
 *    Mood: [mood]. Camera: [camera notes]. 16:9 widescreen cinematic composition."
 */
export function buildSceneImagePrompt(
  scene: Scene,
  characters: Character[],
  artStyle: string,
): string {
  const parts: string[] = [];

  // Art style header
  parts.push(`${artStyle} art style.`);

  // Scene location if present
  if (scene.location) parts.push(`Location: ${scene.location}.`);

  // Visual description (rich Gemini-generated scene description)
  if (scene.visual_description) parts.push(scene.visual_description);

  // Image prompt (Gemini-generated concise prompt)
  if (scene.image_prompt) parts.push(scene.image_prompt);

  // Character Bible consistency blocks — only characters present in this scene
  const sceneCharNames = parseCharactersJson(scene.characters_json);
  const relevantChars  = characters.filter(c =>
    sceneCharNames.some(n => n.toLowerCase() === c.name.toLowerCase()),
  );

  if (relevantChars.length > 0) {
    const blocks = relevantChars.map(c => buildCharacterConsistencyBlock(c));
    parts.push(`Characters: ${blocks.join('. ')}.`);
  }

  // Mood
  if (scene.mood) parts.push(`Mood: ${scene.mood}.`);

  // Camera / composition notes
  if (scene.camera_notes) parts.push(scene.camera_notes);

  // Always request 16:9 widescreen
  parts.push('16:9 widescreen cinematic composition. High detail illustration.');

  return parts.filter(Boolean).join(' ');
}

function parseCharactersJson(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

// ─── Database helpers ─────────────────────────────────────────────────────────

export function getScene(id: string): Scene | undefined {
  return getDb().prepare(`SELECT * FROM scenes WHERE id = ?`).get(id) as Scene | undefined;
}

export function getScenesByProject(projectId: string): Scene[] {
  return getDb()
    .prepare(`SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_order`)
    .all(projectId) as Scene[];
}

function setSceneImageStatus(sceneId: string, status: string): void {
  const db  = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE scenes SET image_status = ?, status = ?, updated_at = ? WHERE id = ?`,
  ).run(status, status === 'ready' ? 'ready' : status === 'generating_image' ? 'generating_image' : 'failed', now, sceneId);
}

export function saveSceneImage(
  sceneId: string,
  buffer: Buffer,
  ext: string,
  meta: Record<string, unknown>,
): Scene {
  const db  = getDb();
  const now = new Date().toISOString();
  const dir = scenesUploadDir();

  const scene = getScene(sceneId);
  if (!scene) throw new Error(`Scene ${sceneId} not found`);

  // Delete previous image if exists
  if (scene.image_path) {
    const old = path.join(dir, scene.image_path);
    if (fs.existsSync(old)) {
      try { fs.unlinkSync(old); } catch { /* ignore */ }
    }
  }

  const filename = `${uuidv4()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);

  db.prepare(`
    UPDATE scenes SET
      image_path     = ?,
      image_status   = 'ready',
      status         = 'ready',
      approval_status = 'pending',
      updated_at     = ?
    WHERE id = ?
  `).run(filename, now, sceneId);

  return getScene(sceneId)!;
}

export function approveSceneImage(sceneId: string): Scene {
  const db  = getDb();
  const now = new Date().toISOString();
  const scene = getScene(sceneId);
  if (!scene) throw new Error('Scene not found');
  if (!scene.image_path) throw new Error('No image to approve');
  db.prepare(
    `UPDATE scenes SET approval_status = 'approved', updated_at = ? WHERE id = ?`,
  ).run(now, sceneId);
  return getScene(sceneId)!;
}

export function rejectSceneImage(sceneId: string): Scene {
  const db  = getDb();
  const now = new Date().toISOString();
  const scene = getScene(sceneId);
  if (!scene) throw new Error('Scene not found');
  db.prepare(
    `UPDATE scenes SET approval_status = 'rejected', updated_at = ? WHERE id = ?`,
  ).run(now, sceneId);
  return getScene(sceneId)!;
}

// ─── Single scene generation ──────────────────────────────────────────────────

export interface GenerateSceneImageResult {
  scene:   Scene;
  prompt:  string;
  skipped: boolean;
  reason?: string;
}

/**
 * Generate an illustration for a single scene.
 * @param forceRegenerate  When false, skips scenes that already have an approved image.
 */
export async function generateSceneImage(
  sceneId:          string,
  artStyle:         string,
  allCharsInProject: Character[],
  forceRegenerate = false,
): Promise<GenerateSceneImageResult> {
  const scene = getScene(sceneId);
  if (!scene) throw new Error(`Scene ${sceneId} not found`);

  // Skip if already approved and not forcing
  if (scene.approval_status === 'approved' && !forceRegenerate) {
    return { scene, prompt: '', skipped: true, reason: 'Already approved' };
  }

  const provider = getImageGenProvider();
  if (!provider.configured) {
    throw new Error(
      provider.notConfiguredReason ?? 'Image generation provider is not configured.',
    );
  }

  const prompt = buildSceneImagePrompt(scene, allCharsInProject, artStyle);

  setSceneImageStatus(sceneId, 'generating_image');

  try {
    const result = await provider.generateImage({
      prompt,
      width:  1360,
      height: 768,
      label: `scene:${scene.scene_order}`,
    });

    const saved = saveSceneImage(sceneId, result.buffer, result.ext, {
      ...result.meta,
      provider:   result.provider,
      model:      result.model,
      cost:       result.cost,
      prompt_len: prompt.length,
    });

    return { scene: saved, prompt, skipped: false };
  } catch (err) {
    setSceneImageStatus(sceneId, 'failed');
    throw err;
  }
}

// ─── Batch generation ─────────────────────────────────────────────────────────

export interface BatchGenerationProgress {
  total:     number;
  completed: number;
  failed:    number;
  skipped:   number;
  current?:  number; // scene_order of currently processing scene
}

export interface BatchGenerationOptions {
  projectId:       string;
  sceneIds?:       string[];  // if omitted, process all scenes for the project
  forceRegenerate: boolean;
  onProgress:      (p: BatchGenerationProgress) => void;
}

/**
 * Generate illustrations for multiple scenes sequentially.
 * Sequential processing is deliberate:
 *   - Prevents memory spikes on the 8 GB machine
 *   - Keeps Cloudflare requests paced
 *   - Allows progress updates after each scene
 */
export async function generateSceneIllustrations(
  opts: BatchGenerationOptions,
): Promise<{ results: GenerateSceneImageResult[]; errors: Array<{ sceneId: string; error: string }> }> {
  const db = getDb();

  // Get project art style
  const project = db.prepare(`SELECT style FROM projects WHERE id = ?`).get(opts.projectId) as { style: string } | undefined;
  if (!project) throw new Error('Project not found');

  const artStyle    = project.style;
  const allChars    = getCharactersByProject(opts.projectId);
  const allScenes   = getScenesByProject(opts.projectId);
  const targetScenes = opts.sceneIds
    ? allScenes.filter(s => opts.sceneIds!.includes(s.id))
    : allScenes;

  if (targetScenes.length === 0) {
    throw new Error('No scenes to generate. Create scenes first via Story Analysis.');
  }

  const progress: BatchGenerationProgress = {
    total:     targetScenes.length,
    completed: 0,
    failed:    0,
    skipped:   0,
  };

  const results: GenerateSceneImageResult[] = [];
  const errors:  Array<{ sceneId: string; error: string }> = [];

  for (const scene of targetScenes) {
    progress.current = scene.scene_order;
    opts.onProgress({ ...progress });

    try {
      const r = await generateSceneImage(scene.id, artStyle, allChars, opts.forceRegenerate);
      results.push(r);
      if (r.skipped) progress.skipped++;
      else           progress.completed++;
    } catch (err) {
      const message = (err as Error).message;
      progress.failed++;
      errors.push({ sceneId: scene.id, error: message });
      // Continue with the next scene — partial success is better than full stop
    }

    opts.onProgress({ ...progress });
  }

  return { results, errors };
}
