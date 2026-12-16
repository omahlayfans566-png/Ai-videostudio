/**
 * Audio production routes — Milestone 6.
 *
 * GET  /api/audio/provider
 *   TTS provider status and voice list.
 *
 * GET  /api/audio/projects/:id/status
 *   Per-project audio summary + per-segment details.
 *
 * POST /api/audio/projects/:id/prepare
 *   Build audio_segment rows from storyboard (no TTS calls).
 *
 * POST /api/audio/projects/:id/generate
 *   Generate all (or specified) audio segments.
 *   Body: { segment_ids?: string[]; force_regenerate?: boolean }
 *
 * POST /api/audio/segments/:id/generate
 *   Generate a single segment.
 *   Body: { force_regenerate?: boolean }
 *
 * POST /api/audio/segments/:id/approve
 * POST /api/audio/segments/:id/reject
 *
 * PATCH /api/audio/characters/:id/voice
 *   Assign a TTS voice to a character.
 *   Body: { voice_id: string }
 *
 * GET  /api/audio/voices
 *   Available voices (with optional ?language= filter).
 */

import { Router, Request, Response } from 'express';
import path from 'path';
import { getDb } from '../db/database';
import { getTTSProvider } from '../services/providers/tts';
import {
  prepareAudioSegments,
  generateProjectAudio,
  generateSegmentAudio,
  approveSegment,
  rejectSegment,
  getAudioSegment,
  getAudioSegmentsByProject,
  getAudioSegmentsByScene,
  getProjectAudioSummary,
} from '../services/audioProduction';
import { createJob, completeJob, failJob, latestJob } from '../services/jobs';

const router = Router();

// ── Provider status ───────────────────────────────────────────────────────────

router.get('/provider', async (_req: Request, res: Response) => {
  const p = getTTSProvider();
  const voices = await p.listVoices('en').catch(() => []);
  res.json({
    success: true,
    data: {
      name:              p.name,
      configured:        p.configured,
      notConfiguredReason: p.notConfiguredReason ?? null,
      commercialUseNote: p.commercialUseNote,
      voice_count:       voices.length,
      sample_voices:     voices.slice(0, 6),
    },
  });
});

// ── Available voices ──────────────────────────────────────────────────────────

router.get('/voices', async (req: Request, res: Response) => {
  const p = getTTSProvider();
  const { language } = req.query;
  const voices = await p.listVoices(language as string | undefined).catch(() => []);
  res.json({ success: true, data: voices });
});

// ── Project status ────────────────────────────────────────────────────────────

router.get('/projects/:id/status', (req: Request, res: Response) => {
  const db = getDb();
  const project = db.prepare(`SELECT id, audio_mode, production_status FROM projects WHERE id = ?`)
    .get(req.params.id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const summary  = getProjectAudioSummary(req.params.id);
  const segments = getAudioSegmentsByProject(req.params.id);
  const job      = latestJob(req.params.id, 'audio');

  // Group segments by scene for the UI
  const byScene = new Map<string, typeof segments>();
  for (const seg of segments) {
    if (!byScene.has(seg.scene_id)) byScene.set(seg.scene_id, []);
    byScene.get(seg.scene_id)!.push(seg);
  }

  res.json({
    success: true,
    data: { project, summary, segments, by_scene: Object.fromEntries(byScene), job: job ?? null },
  });
});

// ── Prepare segments (no TTS) ─────────────────────────────────────────────────

router.post('/projects/:id/prepare', (req: Request, res: Response) => {
  try {
    const segments = prepareAudioSegments(req.params.id);
    res.json({ success: true, data: { segments, count: segments.length } });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
  }
});

// ── Batch generate ────────────────────────────────────────────────────────────

router.post('/projects/:id/generate', async (req: Request, res: Response) => {
  const db = getDb();
  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(req.params.id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found' }); return; }

  const provider = getTTSProvider();
  if (!provider.configured) {
    res.status(503).json({ success: false, error: provider.notConfiguredReason ?? 'TTS not configured' });
    return;
  }

  const { segment_ids, force_regenerate = false } = req.body ?? {};
  const job = createJob(req.params.id, 'audio');

  try {
    const { generated, skipped, errors } = await generateProjectAudio({
      projectId:       req.params.id,
      segmentIds:      Array.isArray(segment_ids) ? segment_ids : undefined,
      forceRegenerate: force_regenerate === true,
      onProgress: (p) => {
        const pct = p.total > 0 ? Math.round(((p.completed + p.failed + p.skipped) / p.total) * 100) : 0;
        db.prepare(`UPDATE generation_jobs SET progress_percent = ?, updated_at = ? WHERE id = ?`)
          .run(pct, new Date().toISOString(), job.id);
      },
    });

    completeJob(job.id, { generated, skipped, errors: errors.length });

    res.json({
      success: true,
      data: {
        generated,
        skipped,
        errors: errors.map(e => ({ segment_id: e.segmentId, error: e.error })),
        job:    latestJob(req.params.id, 'audio'),
        commercial_use_note: provider.commercialUseNote,
      },
    });
  } catch (err) {
    const msg = (err as Error).message;
    failJob(job.id, msg);
    res.status(502).json({ success: false, error: `Audio generation failed: ${msg}` });
  }
});

// ── Single segment generate ───────────────────────────────────────────────────

router.post('/segments/:id/generate', async (req: Request, res: Response) => {
  const seg = getAudioSegment(req.params.id);
  if (!seg) { res.status(404).json({ success: false, error: 'Segment not found' }); return; }

  const provider = getTTSProvider();
  if (!provider.configured) {
    res.status(503).json({ success: false, error: provider.notConfiguredReason });
    return;
  }

  try {
    const updated = await generateSegmentAudio(seg.id, req.body?.force_regenerate === true);
    res.json({
      success: true,
      data:    updated,
      commercial_use_note: provider.commercialUseNote,
    });
  } catch (err) {
    res.status(502).json({ success: false, error: (err as Error).message });
  }
});

// ── Approve / reject ──────────────────────────────────────────────────────────

router.post('/segments/:id/approve', (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: approveSegment(req.params.id) });
  } catch (e) { res.status(400).json({ success: false, error: (e as Error).message }); }
});

router.post('/segments/:id/reject', (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: rejectSegment(req.params.id) });
  } catch (e) { res.status(400).json({ success: false, error: (e as Error).message }); }
});

// ── Character voice assignment ────────────────────────────────────────────────

router.patch('/characters/:id/voice', (req: Request, res: Response) => {
  const { voice_id } = req.body ?? {};
  if (!voice_id || typeof voice_id !== 'string') {
    res.status(400).json({ success: false, error: 'voice_id is required' });
    return;
  }
  const db  = getDb();
  const now = new Date().toISOString();
  const result = db.prepare(
    `UPDATE characters SET voice_id = ?, voice_provider = 'edge-tts', updated_at = ? WHERE id = ?`,
  ).run(voice_id, now, req.params.id);

  if (result.changes === 0) { res.status(404).json({ success: false, error: 'Character not found' }); return; }

  // Also update any pending segments for this character
  db.prepare(
    `UPDATE audio_segments SET voice_id = ?, updated_at = ? WHERE character_id = ? AND status = 'pending'`,
  ).run(voice_id, now, req.params.id);

  const updated = db.prepare(`SELECT * FROM characters WHERE id = ?`).get(req.params.id);
  res.json({ success: true, data: updated });
});

export default router;
