/**
 * Audio Production Service — Milestone 6.
 *
 * Converts the M3 storyboard (scenes with narration_text, dialogue_json,
 * characters_json) into audio segments by:
 *
 *  1. Reading each scene's narration_text and dialogue_json.
 *  2. Building an ordered list of AudioSegment records per scene.
 *  3. Assigning stable voice IDs (narrator uses the project-level narrator voice;
 *     each speaking character receives a unique voice that is stored in
 *     characters.voice_id and reused across all scenes and projects).
 *  4. Calling the TTS provider sequentially to generate MP3 files.
 *  5. Saving files to uploads/audio/ and persisting paths + metadata in DB.
 *
 * Audio mode (from projects.audio_mode):
 *   narration_dialogue — narration + each dialogue line as separate segments
 *   narration_only     — dialogue is woven into narration_text; no separate
 *                        character segments are generated
 *
 * Sequential processing is intentional:
 *   - Prevents rate-limit errors on the Edge TTS service
 *   - Keeps memory consumption low on the 8 GB dev machine
 *   - Allows per-segment progress reporting
 */

import path       from 'path';
import fs         from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getDb }  from '../db/database';
import { getTTSProvider } from './providers/tts';
import { EDGE_TTS_DEFAULT_VOICES, DEFAULT_NARRATOR_VOICE } from './providers/edgeTts';
import type { AudioSegment, AudioSegmentType, Scene, Character } from '../types';

// ─── File storage ─────────────────────────────────────────────────────────────

function audioUploadDir(): string {
  const base = process.env.UPLOADS_DIR
    ? path.resolve(process.cwd(), process.env.UPLOADS_DIR)
    : path.resolve(process.cwd(), '../uploads');
  const dir = path.join(base, 'audio');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ─── Voice assignment ─────────────────────────────────────────────────────────

/**
 * Voices reserved for the narrator and character roles.
 * Female voice for narrator, then alternate male/female for characters
 * so they sound distinct. Never assign the narrator voice to a character.
 */
const FEMALE_VOICES = EDGE_TTS_DEFAULT_VOICES.filter(v => v.gender === 'Female');
const MALE_VOICES   = EDGE_TTS_DEFAULT_VOICES.filter(v => v.gender === 'Male');

const NARRATOR_VOICE = process.env.EDGE_TTS_NARRATOR_VOICE ?? DEFAULT_NARRATOR_VOICE;

/**
 * Returns or creates a stable voice ID for a character.
 * Stored in characters.voice_id so it persists across sessions.
 */
function assignCharacterVoice(
  characterId: string,
  characterName: string,
  voiceHint: string | null,
  usedVoiceIds: Set<string>,
): string {
  const db = getDb();
  const existing = db.prepare(`SELECT voice_id FROM characters WHERE id = ?`).get(characterId) as { voice_id: string | null } | undefined;

  if (existing?.voice_id) return existing.voice_id;

  // Pick a voice not yet used in this project, not the narrator voice
  const candidateFemale = FEMALE_VOICES.filter(v => v.id !== NARRATOR_VOICE && !usedVoiceIds.has(v.id));
  const candidateMale   = MALE_VOICES.filter(v => v.id !== NARRATOR_VOICE && !usedVoiceIds.has(v.id));

  // Simple heuristic from voice_hint
  const wantFemale = voiceHint
    ? /(female|woman|girl|she|her)/i.test(voiceHint)
    : characterName.match(/^(she|her|ms|mrs|miss|lady|queen|princess|girl|mother|daughter|aunt|grandmother)/i) != null;

  const pool = wantFemale
    ? (candidateFemale.length ? candidateFemale : candidateMale)
    : (candidateMale.length ? candidateMale : candidateFemale);

  // Fall back to full pool if needed
  const finalPool = pool.length
    ? pool
    : EDGE_TTS_DEFAULT_VOICES.filter(v => v.id !== NARRATOR_VOICE);

  // Deterministic selection based on character name hash so it's reproducible
  let hash = 0;
  for (let i = 0; i < characterName.length; i++) hash = (hash * 31 + characterName.charCodeAt(i)) >>> 0;
  const chosen = finalPool[hash % finalPool.length].id;

  // Persist
  db.prepare(`UPDATE characters SET voice_id = ?, voice_provider = 'edge-tts', updated_at = ? WHERE id = ?`)
    .run(chosen, new Date().toISOString(), characterId);

  usedVoiceIds.add(chosen);
  return chosen;
}

// ─── Segment preparation ──────────────────────────────────────────────────────

interface DialogueLine {
  speaker:  string;
  line:     string;
  emotion?: string;
}

function parseDialogue(json: string | null): DialogueLine[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

/**
 * Build ordered audio segments for a scene given the audio mode.
 *
 * narration_dialogue:  [narration] [dialogue1] [dialogue2] …
 * narration_only:      [narration with dialogue woven in]
 */
function buildSegmentsForScene(
  scene: Scene,
  audioMode: string,
  charMap: Map<string, Character>,  // name.toLowerCase() → character
): Array<{
  type:        AudioSegmentType;
  text:        string;
  charName?:   string;
  emotion?:    string;
  order:       number;
}> {
  const segments: Array<{ type: AudioSegmentType; text: string; charName?: string; emotion?: string; order: number }> = [];
  let order = 0;

  if (audioMode === 'narration_only') {
    // Weave dialogue into narration as quoted speech
    const dialogues = parseDialogue(scene.dialogue_json);
    let combined = scene.narration_text.trim();
    for (const d of dialogues) {
      combined += ` "${d.speaker} said: ${d.line}"`;
    }
    segments.push({ type: 'narration', text: combined, order: order++ });
  } else {
    // narration_dialogue (default)
    const narText = scene.narration_text.trim();
    if (narText) {
      segments.push({ type: 'narration', text: narText, order: order++ });
    }
    for (const d of parseDialogue(scene.dialogue_json)) {
      const line = d.line?.trim();
      if (!line) continue;
      segments.push({
        type:    'dialogue',
        text:    line,
        charName: d.speaker,
        emotion: d.emotion,
        order:   order++,
      });
    }
  }

  return segments;
}

// ─── Database helpers ─────────────────────────────────────────────────────────

export function getAudioSegment(id: string): AudioSegment | undefined {
  return getDb().prepare(`SELECT * FROM audio_segments WHERE id = ?`).get(id) as AudioSegment | undefined;
}

export function getAudioSegmentsByScene(sceneId: string): AudioSegment[] {
  return getDb()
    .prepare(`SELECT * FROM audio_segments WHERE scene_id = ? ORDER BY segment_order`)
    .all(sceneId) as AudioSegment[];
}

export function getAudioSegmentsByProject(projectId: string): AudioSegment[] {
  return getDb()
    .prepare(`SELECT * FROM audio_segments WHERE project_id = ? ORDER BY segment_order`)
    .all(projectId) as AudioSegment[];
}

function upsertSegment(seg: Omit<AudioSegment, 'created_at' | 'updated_at'>): AudioSegment {
  const db  = getDb();
  const now = new Date().toISOString();

  const existing = db.prepare(`SELECT id FROM audio_segments WHERE scene_id = ? AND segment_order = ?`)
    .get(seg.scene_id, seg.segment_order) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE audio_segments SET
        character_id = ?, segment_type = ?, text = ?, voice_id = ?,
        provider = ?, model = ?, emotion = ?, speaking_rate = ?,
        status = 'pending', approval_status = 'pending',
        audio_path = NULL, duration_seconds = NULL,
        error_message = NULL, gen_meta = NULL, updated_at = ?
      WHERE id = ?
    `).run(seg.character_id, seg.segment_type, seg.text, seg.voice_id,
           seg.provider, seg.model, seg.emotion, seg.speaking_rate, now, existing.id);
    return getAudioSegment(existing.id)!;
  }

  const id = seg.id || uuidv4();
  db.prepare(`
    INSERT INTO audio_segments
      (id, project_id, scene_id, character_id, segment_order, segment_type,
       text, voice_id, provider, model, emotion, speaking_rate, status, approval_status,
       created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', ?, ?)
  `).run(id, seg.project_id, seg.scene_id, seg.character_id, seg.segment_order,
         seg.segment_type, seg.text, seg.voice_id, seg.provider, seg.model,
         seg.emotion, seg.speaking_rate, now, now);
  return getAudioSegment(id)!;
}

function saveAudioFile(
  segmentId: string,
  buffer: Buffer,
  ext: string,
  durationSec: number,
  meta: Record<string, unknown>,
): AudioSegment {
  const db  = getDb();
  const now = new Date().toISOString();
  const seg = getAudioSegment(segmentId);
  if (!seg) throw new Error(`Segment ${segmentId} not found`);

  // Delete old file
  if (seg.audio_path) {
    const old = path.join(audioUploadDir(), seg.audio_path);
    if (fs.existsSync(old)) { try { fs.unlinkSync(old); } catch { /* ok */ } }
  }

  const filename = `${uuidv4()}.${ext}`;
  fs.writeFileSync(path.join(audioUploadDir(), filename), buffer);

  db.prepare(`
    UPDATE audio_segments SET
      audio_path = ?, duration_seconds = ?, status = 'ready',
      gen_meta = ?, error_message = NULL, updated_at = ?
    WHERE id = ?
  `).run(filename, durationSec, JSON.stringify(meta), now, segmentId);

  return getAudioSegment(segmentId)!;
}

function markSegmentFailed(segmentId: string, errorMessage: string): void {
  getDb().prepare(
    `UPDATE audio_segments SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?`,
  ).run(errorMessage.slice(0, 1000), new Date().toISOString(), segmentId);
}

export function approveSegment(segmentId: string): AudioSegment {
  const seg = getAudioSegment(segmentId);
  if (!seg) throw new Error('Segment not found');
  if (!seg.audio_path) throw new Error('No audio to approve');
  getDb().prepare(
    `UPDATE audio_segments SET approval_status = 'approved', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), segmentId);
  return getAudioSegment(segmentId)!;
}

export function rejectSegment(segmentId: string): AudioSegment {
  const seg = getAudioSegment(segmentId);
  if (!seg) throw new Error('Segment not found');
  getDb().prepare(
    `UPDATE audio_segments SET approval_status = 'rejected', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), segmentId);
  return getAudioSegment(segmentId)!;
}

// ─── Single segment generation ────────────────────────────────────────────────

export async function generateSegmentAudio(
  segmentId:        string,
  forceRegenerate = false,
): Promise<AudioSegment> {
  const seg = getAudioSegment(segmentId);
  if (!seg) throw new Error(`Segment ${segmentId} not found`);

  if (seg.approval_status === 'approved' && !forceRegenerate) {
    return seg; // skip — already approved
  }
  if (!seg.voice_id) throw new Error(`Segment ${segmentId} has no voice_id assigned`);

  const provider = getTTSProvider();
  if (!provider.configured) {
    throw new Error(provider.notConfiguredReason ?? 'TTS provider not configured');
  }

  getDb().prepare(
    `UPDATE audio_segments SET status = 'generating', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), segmentId);

  try {
    const result = await provider.generateSpeech({
      text:         seg.text,
      voiceId:      seg.voice_id,
      speakingRate: seg.speaking_rate ?? undefined,
      emotion:      seg.emotion ?? undefined,
      label:        `seg:${seg.segment_type}:${seg.segment_order}`,
    });

    return saveAudioFile(segmentId, result.buffer, result.ext, result.durationSeconds, result.meta);
  } catch (err) {
    const msg = (err as Error).message;
    markSegmentFailed(segmentId, msg);
    throw err;
  }
}

// ─── Prepare storyboard segments (no TTS calls) ───────────────────────────────

/**
 * Reads all scenes for a project, builds AudioSegment rows with voice assignments,
 * and upserts them into audio_segments. Does NOT call the TTS API.
 * This is the "prepare" step — run before generate.
 */
export function prepareAudioSegments(projectId: string): AudioSegment[] {
  const db = getDb();

  const project = db.prepare(`SELECT audio_mode FROM projects WHERE id = ?`).get(projectId) as { audio_mode: string } | undefined;
  if (!project) throw new Error('Project not found');

  const scenes = db.prepare(`SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_order`).all(projectId) as Scene[];
  if (scenes.length === 0) throw new Error('No scenes found — run story analysis first');

  const characters = db.prepare(`SELECT * FROM characters WHERE project_id = ?`).all(projectId) as Character[];
  const charMap    = new Map(characters.map(c => [c.name.toLowerCase(), c]));

  // Build set of voice IDs already assigned to characters in this project
  const usedVoices = new Set<string>(
    characters.map(c => c.voice_id).filter(Boolean) as string[],
  );
  usedVoices.add(NARRATOR_VOICE); // reserve narrator voice

  const provider = getTTSProvider();
  const all: AudioSegment[] = [];

  for (const scene of scenes) {
    const rawSegs = buildSegmentsForScene(scene, project.audio_mode, charMap);

    for (const raw of rawSegs) {
      let voiceId = NARRATOR_VOICE;
      let characterId: string | null = null;

      if (raw.type === 'dialogue' && raw.charName) {
        const char = charMap.get(raw.charName.toLowerCase());
        if (char) {
          voiceId     = assignCharacterVoice(char.id, char.name, char.voice_hint, usedVoices);
          characterId = char.id;
        }
      }

      const seg = upsertSegment({
        id:            uuidv4(),
        project_id:    projectId,
        scene_id:      scene.id,
        character_id:  characterId,
        segment_order: raw.order,
        segment_type:  raw.type,
        text:          raw.text,
        voice_id:      voiceId,
        provider:      provider.name,
        model:         null,
        emotion:       raw.emotion ?? null,
        speaking_rate: null,
        audio_path:    null,
        duration_seconds: null,
        status:        'pending',
        approval_status: 'pending',
        error_message: null,
        gen_meta:      null,
      });
      all.push(seg);
    }
  }

  return all;
}

// ─── Batch audio generation ───────────────────────────────────────────────────

export interface AudioBatchProgress {
  total:     number;
  completed: number;
  failed:    number;
  skipped:   number;
  current_text?: string;
}

export interface AudioBatchOptions {
  projectId:       string;
  segmentIds?:     string[];
  forceRegenerate: boolean;
  onProgress:      (p: AudioBatchProgress) => void;
}

export async function generateProjectAudio(opts: AudioBatchOptions): Promise<{
  generated: number;
  skipped:   number;
  errors:    Array<{ segmentId: string; error: string }>;
}> {
  // Prepare segments first (idempotent)
  prepareAudioSegments(opts.projectId);

  const all = getAudioSegmentsByProject(opts.projectId);
  const targets = opts.segmentIds
    ? all.filter(s => opts.segmentIds!.includes(s.id))
    : all;

  if (targets.length === 0) throw new Error('No audio segments to generate');

  const prog: AudioBatchProgress = { total: targets.length, completed: 0, failed: 0, skipped: 0 };
  let generated = 0;
  const errors: Array<{ segmentId: string; error: string }> = [];

  for (const seg of targets) {
    prog.current_text = seg.text.slice(0, 60);
    opts.onProgress({ ...prog });

    if (seg.approval_status === 'approved' && !opts.forceRegenerate) {
      prog.skipped++;
      opts.onProgress({ ...prog });
      continue;
    }

    try {
      await generateSegmentAudio(seg.id, opts.forceRegenerate);
      prog.completed++;
      generated++;
    } catch (err) {
      prog.failed++;
      errors.push({ segmentId: seg.id, error: (err as Error).message });
    }

    opts.onProgress({ ...prog });
  }

  // Update scene audio_status
  const db = getDb();
  const sceneIds = [...new Set(targets.map(s => s.scene_id))];
  for (const sceneId of sceneIds) {
    const segs = getAudioSegmentsByScene(sceneId);
    const allReady = segs.length > 0 && segs.every(s => s.status === 'ready');
    const anyFailed = segs.some(s => s.status === 'failed');
    const newStatus = allReady ? 'ready' : anyFailed ? 'failed' : 'generating_audio';
    db.prepare(`UPDATE scenes SET audio_status = ?, updated_at = ? WHERE id = ?`)
      .run(newStatus, new Date().toISOString(), sceneId);
  }

  // Update project production_status
  db.prepare(`UPDATE projects SET production_status = 'audio_ready', updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), opts.projectId);

  return { generated, skipped: prog.skipped, errors };
}

// ─── Project audio summary ────────────────────────────────────────────────────

export function getProjectAudioSummary(projectId: string): {
  total: number; pending: number; ready: number; failed: number; approved: number;
} {
  const segs = getAudioSegmentsByProject(projectId);
  return {
    total:    segs.length,
    pending:  segs.filter(s => s.status === 'pending').length,
    ready:    segs.filter(s => s.status === 'ready').length,
    failed:   segs.filter(s => s.status === 'failed').length,
    approved: segs.filter(s => s.approval_status === 'approved').length,
  };
}
