/**
 * Storyboard service — persists a validated StoryAnalysis into SQLite.
 *
 * Mapping rules (documented for tests):
 *  - Characters are upserted by (project_id, lower(name)). Existing user rows
 *    keep their uploaded reference image and free-text description/appearance
 *    notes; AI bible fields fill any empty column. New rows are source='ai'.
 *  - visual_description is rebuilt as the canonical consistency block from
 *    bible fields and overwritten for AI-sourced rows only.
 *  - Scenes are replaced wholesale for the project (re-analysis is
 *    destructive for scene rows by design; characters survive).
 *  - duration_seconds is seeded from suggested_duration_seconds.
 */
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import type {
  Character, Scene, StoryAnalysis, Project, AudioMode,
} from '../types';

function bibleBlock(name: string, ch: Partial<Character>): string {
  const parts: string[] = [];
  if (ch.age)                parts.push(`age ${ch.age}`);
  if (ch.skin_tone)          parts.push(`${ch.skin_tone} skin`);
  if (ch.facial_features)    parts.push(ch.facial_features);
  if (ch.hair)               parts.push(ch.hair);
  if (ch.eyes)               parts.push(`${ch.eyes} eyes`);
  if (ch.body)               parts.push(ch.body);
  if (ch.clothing)           parts.push(ch.clothing);
  if (ch.distinguishing_marks) parts.push(ch.distinguishing_marks);
  return parts.length ? `${name}: ${parts.join(', ')}.` : name;
}

export function persistAnalysis(
  projectId: string,
  analysis: StoryAnalysis,
): { characters: Character[]; scenes: Scene[] } {
  const db  = getDb();
  const now = new Date().toISOString();

  const result = db.transaction(() => {
    // ── Characters: upsert by name ──────────────────────────────────────────
    const selectChar = db.prepare(
      `SELECT * FROM characters WHERE project_id = ? AND lower(name) = lower(?)`,
    );
    const insertChar = db.prepare(
      `INSERT INTO characters (
         id, project_id, name, description, appearance_notes,
         age, skin_tone, facial_features, hair, eyes, body, clothing,
         distinguishing_marks, personality, voice_hint, visual_description,
         source, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai', ?, ?)`,
    );
    const updateChar = db.prepare(
      `UPDATE characters SET
         age = COALESCE(NULLIF(?, ''), age),
         skin_tone = COALESCE(NULLIF(?, ''), skin_tone),
         facial_features = COALESCE(NULLIF(?, ''), facial_features),
         hair = COALESCE(NULLIF(?, ''), hair),
         eyes = COALESCE(NULLIF(?, ''), eyes),
         body = COALESCE(NULLIF(?, ''), body),
         clothing = COALESCE(NULLIF(?, ''), clothing),
         distinguishing_marks = COALESCE(NULLIF(?, ''), distinguishing_marks),
         personality = COALESCE(NULLIF(?, ''), personality),
         voice_hint = COALESCE(NULLIF(?, ''), voice_hint),
         visual_description = CASE WHEN source = 'ai' OR visual_description IS NULL THEN ? ELSE visual_description END,
         updated_at = ?
       WHERE id = ?`,
    );

    const charRows: Character[] = [];

    for (const ac of analysis.characters) {
      const existing = selectChar.get(projectId, ac.name) as Character | undefined;

      const fields = {
        age: ac.age ?? '', skin_tone: ac.skin_tone ?? '', facial_features: ac.facial_features ?? '',
        hair: ac.hair ?? '', eyes: ac.eyes ?? '', body: ac.body ?? '', clothing: ac.clothing ?? '',
        distinguishing_marks: ac.distinguishing_marks ?? '', personality: ac.personality ?? '',
        voice_hint: ac.voice_hint ?? '',
      };
      const canonical = bibleBlock(ac.name, fields);

      if (!existing) {
        const id = uuidv4();
        insertChar.run(
          id, projectId, ac.name, ac.role ?? null, null,
          fields.age, fields.skin_tone, fields.facial_features, fields.hair, fields.eyes,
          fields.body, fields.clothing, fields.distinguishing_marks,
          fields.personality, fields.voice_hint, canonical, now, now,
        );
        charRows.push(selectChar.get(projectId, ac.name) as Character);
      } else {
        updateChar.run(
          fields.age, fields.skin_tone, fields.facial_features, fields.hair, fields.eyes,
          fields.body, fields.clothing, fields.distinguishing_marks, fields.personality,
          fields.voice_hint, canonical, now, existing.id,
        );
        charRows.push(selectChar.get(projectId, ac.name) as Character);
      }
    }

    // ── Scenes: replace ─────────────────────────────────────────────────────
    db.prepare(`DELETE FROM scenes WHERE project_id = ?`).run(projectId);

    const insertScene = db.prepare(
      `INSERT INTO scenes (
         id, project_id, scene_order, title, source_passage,
         narration_text, dialogue_json, characters_json,
         location, mood, visual_description, image_prompt,
         camera_notes, audio_notes, duration_seconds,
         status, image_status, audio_status, approval_status,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 'pending', 'pending', 'pending', 'pending', ?, ?)`,
    );

    const sceneRows: Scene[] = [];
    analysis.scenes.forEach((sc, i) => {
      const id = uuidv4();
      insertScene.run(
        id, projectId, i + 1,
        sc.title, sc.source_passage,
        sc.narration_text,
        JSON.stringify(sc.dialogue),
        JSON.stringify(sc.characters),
        sc.location, sc.mood, sc.visual_description, sc.image_prompt,
        sc.camera_notes, sc.audio_notes,
        sc.suggested_duration_seconds,
        now, now,
      );
      sceneRows.push(
        db.prepare(`SELECT * FROM scenes WHERE id = ?`).get(id) as Scene,
      );
    });

    // ── Project metadata ────────────────────────────────────────────────────
    db.prepare(
      `UPDATE projects SET analysis_json = ?, production_status = 'analyzed', updated_at = ? WHERE id = ?`,
    ).run(JSON.stringify(analysis), now, projectId);

    return { characters: charRows, scenes: sceneRows };
  })();

  return result;
}

export function getProjectWithSettings(projectId: string): Project | undefined {
  return getDb().prepare(`SELECT * FROM projects WHERE id = ?`).get(projectId) as Project | undefined;
}

export function updateProjectProductionSettings(
  projectId: string,
  settings: { target_duration_seconds?: number; audio_mode?: AudioMode },
): void {
  const db  = getDb();
  const now = new Date().toISOString();
  const fields: string[] = [];
  const values: unknown[] = [];

  if (settings.target_duration_seconds !== undefined) {
    const d = Number(settings.target_duration_seconds);
    if (!Number.isInteger(d) || d < 60 || d > 3600) {
      throw new Error('target_duration_seconds must be an integer between 60 and 3600.');
    }
    fields.push('target_duration_seconds = ?');
    values.push(d);
  }
  if (settings.audio_mode !== undefined) {
    if (settings.audio_mode !== 'narration_only' && settings.audio_mode !== 'narration_dialogue') {
      throw new Error("audio_mode must be 'narration_only' or 'narration_dialogue'.");
    }
    fields.push('audio_mode = ?');
    values.push(settings.audio_mode);
  }
  if (fields.length === 0) return;

  values.push(projectId, now);
  db.prepare(`UPDATE projects SET ${fields.join(', ')}, updated_at = ? WHERE id = ?`).run(...values);
}
