/**
 * Scene illustration routes — Milestone 5.
 *
 * POST /api/illustrations/projects/:id/generate
 *   Start sequential batch generation for all (or specified) scenes.
 *   Returns immediately with job info; progress via GET below.
 *
 * GET  /api/illustrations/projects/:id/status
 *   Returns per-scene image status and generation job info.
 *
 * POST /api/illustrations/scenes/:id/generate
 *   Regenerate a single scene image.
 *
 * POST /api/illustrations/scenes/:id/approve
 *   Approve the current scene image.
 *
 * POST /api/illustrations/scenes/:id/reject
 *   Mark current image as rejected (clears image, resets to pending).
 *
 * GET  /api/illustrations/provider
 *   Image provider status (passed through from imageGen adapter).
 */

import { Router, Request, Response } from 'express';
import { getDb } from '../db/database';
import { getImageGenProvider } from '../services/providers/imageGen';
import {
  generateSceneIllustrations, generateSceneImage,
  approveSceneImage, rejectSceneImage,
  getScenesByProject, getScene, buildSceneImagePrompt,
} from '../services/sceneIllustration';
import { getCharactersByProject } from '../services/characterBible';
import { createJob, completeJob, failJob, latestJob } from '../services/jobs';
import type { Scene } from '../types';

const router = Router();

// ── Provider info ─────────────────────────────────────────────────────────────

router.get('/provider', (_req: Request, res: Response) => {
  const p = getImageGenProvider();
  res.json({
    success: true,
    data: {
      name:              p.name,
      configured:        p.configured,
      notConfiguredReason: p.notConfiguredReason ?? null,
      consistencyNote:   p.consistencyNote,
      freeQuotaNote:     'Cloudflare Workers AI: 10,000 Neurons/day free (~173 images/day). Resets 00:00 UTC.',
    },
  });
});

// ── Project-level status ──────────────────────────────────────────────────────

router.get('/projects/:id/status', (req: Request, res: Response) => {
  const db = getDb();
  const project = db.prepare(`SELECT id, style FROM projects WHERE id = ?`).get(req.params.id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const scenes  = getScenesByProject(req.params.id) as Scene[];
  const job     = latestJob(req.params.id, 'illustrations');
  const chars   = getCharactersByProject(req.params.id);

  const summary = {
    total:    scenes.length,
    pending:  scenes.filter(s => s.image_status === 'pending').length,
    ready:    scenes.filter(s => s.image_status === 'ready').length,
    failed:   scenes.filter(s => s.image_status === 'failed').length,
    approved: scenes.filter(s => s.approval_status === 'approved').length,
    generating: scenes.filter(s => s.image_status === 'generating_image').length,
  };

  // Attach prompt preview for each scene so the UI can show what will be generated
  const scenesWithPrompt = scenes.map(s => ({
    ...s,
    _prompt_preview: buildSceneImagePrompt(s, chars, (project as { style: string }).style).slice(0, 200),
  }));

  res.json({ success: true, data: { scenes: scenesWithPrompt, summary, job: job ?? null } });
});

// ── Batch generate ────────────────────────────────────────────────────────────

/**
 * POST /api/illustrations/projects/:id/generate
 * Body: { scene_ids?: string[]; force_regenerate?: boolean }
 *
 * Runs synchronously (sequential per-scene) and streams progress via
 * in-memory job row. Returns when all scenes are processed.
 * Max scenes per call is capped at 40 to prevent runaway on the dev machine.
 */
router.post('/projects/:id/generate', async (req: Request, res: Response) => {
  const db      = getDb();
  const project = db.prepare(`SELECT id, style FROM projects WHERE id = ?`).get(req.params.id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const provider = getImageGenProvider();
  if (!provider.configured) {
    res.status(503).json({
      success: false,
      error:   provider.notConfiguredReason ?? 'Image generation provider is not configured.',
      hint:    'Add CF_ACCOUNT_ID and CF_API_TOKEN to server/.env',
    });
    return;
  }

  const scenes = getScenesByProject(req.params.id);
  if (scenes.length === 0) {
    res.status(400).json({
      success: false,
      error:   'No scenes found. Run story analysis first to create scenes.',
    });
    return;
  }

  const { scene_ids, force_regenerate = false } = req.body ?? {};
  const forceRegenerate = force_regenerate === true;

  // Cap batch size to prevent runaway
  const MAX_BATCH = 40;
  const targetIds: string[] | undefined = Array.isArray(scene_ids) ? scene_ids.slice(0, MAX_BATCH) : undefined;
  const targetCount = targetIds ? targetIds.length : Math.min(scenes.length, MAX_BATCH);

  const job = createJob(req.params.id, 'illustrations');

  try {
    const { results, errors } = await generateSceneIllustrations({
      projectId:       req.params.id,
      sceneIds:        targetIds,
      forceRegenerate,
      onProgress: (p) => {
        // Update job progress in DB for polling
        const pct = p.total > 0 ? Math.round(((p.completed + p.failed + p.skipped) / p.total) * 100) : 0;
        db.prepare(`UPDATE generation_jobs SET progress_percent = ?, updated_at = ? WHERE id = ?`)
          .run(pct, new Date().toISOString(), job.id);
      },
    });

    const generated = results.filter(r => !r.skipped).length;
    const skipped   = results.filter(r =>  r.skipped).length;

    completeJob(job.id, {
      total:     targetCount,
      generated,
      skipped,
      errors:    errors.length,
    });

    // Update project production_status
    db.prepare(`UPDATE projects SET production_status = 'illustrated', updated_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), req.params.id);

    res.json({
      success: true,
      data: {
        generated,
        skipped,
        errors:  errors.map(e => ({ scene_id: e.sceneId, error: e.error })),
        job:     latestJob(req.params.id, 'illustrations'),
        consistency_note: provider.consistencyNote,
      },
    });
  } catch (err) {
    const message = (err as Error).message;
    failJob(job.id, message);
    res.status(502).json({ success: false, error: `Scene illustration failed: ${message}` });
  }
});

// ── Single scene generate ─────────────────────────────────────────────────────

router.post('/scenes/:id/generate', async (req: Request, res: Response) => {
  const scene = getScene(req.params.id);
  if (!scene) { res.status(404).json({ success: false, error: 'Scene not found' }); return; }

  const provider = getImageGenProvider();
  if (!provider.configured) {
    res.status(503).json({ success: false, error: provider.notConfiguredReason, hint: 'Add CF credentials to server/.env' });
    return;
  }

  const db      = getDb();
  const project = db.prepare(`SELECT style FROM projects WHERE id = ?`).get(scene.project_id) as { style: string } | undefined;
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const allChars       = getCharactersByProject(scene.project_id);
  const forceRegenerate = req.body?.force_regenerate === true;

  try {
    const result = await generateSceneImage(scene.id, project.style, allChars, forceRegenerate);
    res.json({
      success: true,
      data:    result.scene,
      prompt:  result.prompt,
      skipped: result.skipped,
      reason:  result.reason,
      consistency_note: provider.consistencyNote,
    });
  } catch (err) {
    res.status(502).json({ success: false, error: `Image generation failed: ${(err as Error).message}` });
  }
});

// ── Approve / reject ──────────────────────────────────────────────────────────

router.post('/scenes/:id/approve', (req: Request, res: Response) => {
  try {
    const scene = approveSceneImage(req.params.id);
    res.json({ success: true, data: scene });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
  }
});

router.post('/scenes/:id/reject', (req: Request, res: Response) => {
  try {
    const scene = rejectSceneImage(req.params.id);
    res.json({ success: true, data: scene });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
  }
});

// ── Prompt preview (non-destructive) ─────────────────────────────────────────

router.get('/scenes/:id/prompt-preview', (req: Request, res: Response) => {
  const scene = getScene(req.params.id);
  if (!scene) { res.status(404).json({ success: false, error: 'Scene not found' }); return; }

  const db      = getDb();
  const project = db.prepare(`SELECT style FROM projects WHERE id = ?`).get(scene.project_id) as { style: string } | undefined;
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const chars  = getCharactersByProject(scene.project_id);
  const prompt = buildSceneImagePrompt(scene, chars, project.style);
  res.json({ success: true, data: { prompt, length: prompt.length } });
});

export default router;
