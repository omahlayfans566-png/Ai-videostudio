/**
 * Story analysis routes (Milestone 3).
 *
 *  POST /api/projects/:id/analyze     — run AI story analysis and build storyboard
 *  GET  /api/projects/:id/analysis     — return last stored analysis JSON
 *  GET  /api/providers                — provider availability for the UI
 */
import { Router, Request, Response } from 'express';
import { getDb } from '../db/database';
import { getStoryAnalysisProvider } from '../services/providers/storyAnalysis';
import { getImageGenProvider } from '../services/providers/imageGen';
import { persistAnalysis, getProjectWithSettings, updateProjectProductionSettings } from '../services/storyboard';
import { createJob, completeJob, failJob, latestJob } from '../services/jobs';
import type { AudioMode, Character, Scene, StoryAnalysis, Project } from '../types';

const router = Router();

// Provider availability (no secret material — only configured/not configured).
router.get('/providers', (_req: Request, res: Response) => {
  const story = getStoryAnalysisProvider();
  const image = getImageGenProvider();
  res.json({
    success: true,
    data: {
      storyAnalysis: {
        name: story.name,
        configured: story.configured,
        notConfiguredReason: story.notConfiguredReason ?? null,
      },
      imageGeneration: {
        name: image.name,
        configured: image.configured,
        notConfiguredReason: image.notConfiguredReason ?? null,
        consistencyNote: image.consistencyNote,
        freeQuotaNote: 'Cloudflare Workers AI: 10,000 Neurons/day free (~173 images/day). Resets 00:00 UTC.',
      },
    },
  });
});

// POST /api/analysis/projects/:id/analyze
router.post('/projects/:id/analyze', async (req: Request, res: Response) => {
  const db = getDb();
  const projectId = req.params.id;

  const project = getProjectWithSettings(projectId);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  if (!project.story_text || project.story_text.trim().length < 50) {
    res.status(400).json({
      success: false,
      error: 'Project needs story text of at least 50 characters before analysis.',
    });
    return;
  }

  // Optional inline settings update (duration/audio mode chosen in the UI).
  try {
    const { target_duration_seconds, audio_mode } = req.body ?? {};
    updateProjectProductionSettings(projectId, {
      ...(target_duration_seconds !== undefined ? { target_duration_seconds: Number(target_duration_seconds) } : {}),
      ...(audio_mode !== undefined ? { audio_mode: audio_mode as AudioMode } : {}),
    });
  } catch (e) {
    res.status(400).json({ success: false, error: (e as Error).message });
    return;
  }

  const fresh = getProjectWithSettings(projectId)!;
  const targetDuration = fresh.target_duration_seconds ?? 300; // default 5 minutes

  const provider = getStoryAnalysisProvider();
  if (!provider.configured) {
    res.status(503).json({
      success: false,
      error: provider.notConfiguredReason ?? 'Story analysis provider is not configured.',
    });
    return;
  }

  const job = createJob(projectId, 'analyze');

  try {
    const analysis = await provider.analyzeStory({
      storyText: fresh.story_text!,
      targetDurationSeconds: targetDuration,
      audioMode: fresh.audio_mode,
      artStyle: fresh.style,
    });

    const { characters, scenes } = persistAnalysis(projectId, analysis);
    completeJob(job.id, {
      scene_count: scenes.length,
      character_count: characters.length,
      sufficient_material: analysis.sufficient_material,
    });

    const updated = getProjectWithSettings(projectId)!;

    res.json({
      success: true,
      data: {
        analysis,
        characters,
        scenes,
        project: updated,
        note: analysis.sufficient_material
          ? undefined
          : analysis.duration_note ?? 'Story material is shorter than the requested duration.',
      },
    });
  } catch (e) {
    const message = (e as Error).message;
    failJob(job.id, message);
    db.prepare(
      `UPDATE projects SET production_status = 'analyze_failed', updated_at = ? WHERE id = ?`,
    ).run(new Date().toISOString(), projectId);
    res.status(502).json({ success: false, error: `Story analysis failed: ${message}` });
  }
});

// GET /api/analysis/projects/:id/analysis
router.get('/projects/:id/analysis', (req: Request, res: Response) => {
  const project = getProjectWithSettings(req.params.id);
  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }
  if (!project.analysis_json) {
    res.status(404).json({ success: false, error: 'No analysis stored for this project yet.' });
    return;
  }

  let analysis: StoryAnalysis;
  try {
    analysis = JSON.parse(project.analysis_json) as StoryAnalysis;
  } catch {
    res.status(500).json({ success: false, error: 'Stored analysis is corrupt.' });
    return;
  }

  const characters = getDb()
    .prepare(`SELECT * FROM characters WHERE project_id = ? ORDER BY name`)
    .all(req.params.id) as Character[];
  const scenes = getDb()
    .prepare(`SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_order`)
    .all(req.params.id) as Scene[];
  const job = latestJob(req.params.id, 'analyze');

  res.json({ success: true, data: { analysis, characters, scenes, job } });
});

export default router;
