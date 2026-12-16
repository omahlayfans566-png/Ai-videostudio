/**
 * SQL DDL statements for every table.
 * Migrations are additive and version-guarded (see migrate.ts).
 */

export const CREATE_PROJECTS_TABLE = `
  CREATE TABLE IF NOT EXISTS projects (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    description TEXT,
    status      TEXT NOT NULL DEFAULT 'draft'
                  CHECK(status IN ('draft','processing','completed','failed')),
    story_text  TEXT,
    style       TEXT NOT NULL DEFAULT 'illustrated',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )
`;

export const CREATE_CHARACTERS_TABLE = `
  CREATE TABLE IF NOT EXISTS characters (
    id                   TEXT PRIMARY KEY,
    project_id           TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name                 TEXT NOT NULL,
    description          TEXT,
    reference_image_path TEXT,
    appearance_notes     TEXT,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )
`;

export const CREATE_SCENES_TABLE = `
  CREATE TABLE IF NOT EXISTS scenes (
    id               TEXT PRIMARY KEY,
    project_id       TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    scene_order      INTEGER NOT NULL,
    narration_text   TEXT NOT NULL,
    image_prompt     TEXT,
    image_path       TEXT,
    audio_path       TEXT,
    duration_seconds REAL,
    status           TEXT NOT NULL DEFAULT 'pending'
                       CHECK(status IN (
                         'pending','generating_image',
                         'generating_audio','ready','failed'
                       )),
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(project_id, scene_order)
  )
`;

export const CREATE_VIDEO_JOBS_TABLE = `
  CREATE TABLE IF NOT EXISTS video_jobs (
    id               TEXT PRIMARY KEY,
    project_id       TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    status           TEXT NOT NULL DEFAULT 'queued'
                       CHECK(status IN ('queued','processing','completed','failed')),
    output_path      TEXT,
    error_message    TEXT,
    progress_percent INTEGER NOT NULL DEFAULT 0,
    started_at       TEXT,
    completed_at     TEXT,
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )
`;

export const CREATE_GENERATION_JOBS_TABLE = `
  CREATE TABLE IF NOT EXISTS generation_jobs (
    id               TEXT PRIMARY KEY,
    project_id       TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    stage            TEXT NOT NULL
                       CHECK(stage IN ('analyze','characters','illustrations','audio','assembly')),
    status           TEXT NOT NULL DEFAULT 'queued'
                       CHECK(status IN ('queued','processing','completed','failed','cancelled')),
    progress_percent INTEGER NOT NULL DEFAULT 0,
    attempts         INTEGER NOT NULL DEFAULT 0,
    error_message    TEXT,
    payload_json     TEXT,
    started_at       TEXT,
    completed_at     TEXT,
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )
`;

// Indexes
export const INDEXES = [
  `CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_scenes_project     ON scenes(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_scenes_order       ON scenes(project_id, scene_order)`,
  `CREATE INDEX IF NOT EXISTS idx_video_jobs_project ON video_jobs(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_projects_status    ON projects(status)`,
  `CREATE INDEX IF NOT EXISTS idx_gen_jobs_project   ON generation_jobs(project_id, stage)`,
];

// ─── Migration v2 (M3) — additive columns ─────────────────────────────────────

export const MIGRATION_V2_COLUMNS: Record<string, string[]> = {
  projects: [
    `ALTER TABLE projects ADD COLUMN target_duration_seconds INTEGER`,
    `ALTER TABLE projects ADD COLUMN audio_mode TEXT NOT NULL DEFAULT 'narration_dialogue'`,
    `ALTER TABLE projects ADD COLUMN production_status TEXT NOT NULL DEFAULT 'draft'`,
    `ALTER TABLE projects ADD COLUMN analysis_json TEXT`,
  ],
  characters: [
    `ALTER TABLE characters ADD COLUMN age                TEXT`,
    `ALTER TABLE characters ADD COLUMN skin_tone          TEXT`,
    `ALTER TABLE characters ADD COLUMN facial_features    TEXT`,
    `ALTER TABLE characters ADD COLUMN hair               TEXT`,
    `ALTER TABLE characters ADD COLUMN eyes               TEXT`,
    `ALTER TABLE characters ADD COLUMN body               TEXT`,
    `ALTER TABLE characters ADD COLUMN clothing           TEXT`,
    `ALTER TABLE characters ADD COLUMN distinguishing_marks TEXT`,
    `ALTER TABLE characters ADD COLUMN personality        TEXT`,
    `ALTER TABLE characters ADD COLUMN voice_hint         TEXT`,
    `ALTER TABLE characters ADD COLUMN visual_description TEXT`,
    `ALTER TABLE characters ADD COLUMN source             TEXT NOT NULL DEFAULT 'user'`,
  ],
  scenes: [
    `ALTER TABLE scenes ADD COLUMN title               TEXT`,
    `ALTER TABLE scenes ADD COLUMN source_passage      TEXT`,
    `ALTER TABLE scenes ADD COLUMN dialogue_json       TEXT`,
    `ALTER TABLE scenes ADD COLUMN characters_json     TEXT`,
    `ALTER TABLE scenes ADD COLUMN location            TEXT`,
    `ALTER TABLE scenes ADD COLUMN mood                TEXT`,
    `ALTER TABLE scenes ADD COLUMN visual_description  TEXT`,
    `ALTER TABLE scenes ADD COLUMN camera_notes        TEXT`,
    `ALTER TABLE scenes ADD COLUMN audio_notes         TEXT`,
    `ALTER TABLE scenes ADD COLUMN image_status        TEXT NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE scenes ADD COLUMN audio_status        TEXT NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE scenes ADD COLUMN approval_status     TEXT NOT NULL DEFAULT 'pending'`,
  ],
};

// ─── Migration v3 (M4) — character reference image generation tracking ────────

export const MIGRATION_V3_COLUMNS: Record<string, string[]> = {
  characters: [
    `ALTER TABLE characters ADD COLUMN reference_image_status   TEXT NOT NULL DEFAULT 'none'`,
    `ALTER TABLE characters ADD COLUMN reference_image_provider TEXT`,
    `ALTER TABLE characters ADD COLUMN reference_image_gen_meta TEXT`,
    `ALTER TABLE characters ADD COLUMN reference_image_approved INTEGER NOT NULL DEFAULT 0`,
  ],
};

// ─── Migration v4 (M6) — audio segments table + voice_id on characters ────────

export const CREATE_AUDIO_SEGMENTS_TABLE = `
  CREATE TABLE IF NOT EXISTS audio_segments (
    id              TEXT PRIMARY KEY,
    project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    scene_id        TEXT NOT NULL REFERENCES scenes(id)   ON DELETE CASCADE,
    character_id    TEXT REFERENCES characters(id)        ON DELETE SET NULL,
    segment_order   INTEGER NOT NULL,
    segment_type    TEXT NOT NULL CHECK(segment_type IN ('narration','dialogue')),
    text            TEXT NOT NULL,
    voice_id        TEXT,
    provider        TEXT,
    model           TEXT,
    emotion         TEXT,
    speaking_rate   REAL,
    audio_path      TEXT,
    duration_seconds REAL,
    status          TEXT NOT NULL DEFAULT 'pending'
                      CHECK(status IN ('pending','generating','ready','failed')),
    approval_status TEXT NOT NULL DEFAULT 'pending'
                      CHECK(approval_status IN ('pending','approved','rejected')),
    error_message   TEXT,
    gen_meta        TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(scene_id, segment_order)
  )
`;

export const MIGRATION_V4_COLUMNS: Record<string, string[]> = {
  characters: [
    `ALTER TABLE characters ADD COLUMN voice_id TEXT`,
    `ALTER TABLE characters ADD COLUMN voice_provider TEXT`,
  ],
  scenes: [
    `ALTER TABLE scenes ADD COLUMN audio_status_detail TEXT`,
  ],
};

// Updated_at trigger factory
export function makeUpdatedAtTrigger(table: string): string {
  return `
    CREATE TRIGGER IF NOT EXISTS trg_${table}_updated_at
    AFTER UPDATE ON ${table}
    FOR EACH ROW
    BEGIN
      UPDATE ${table}
      SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = OLD.id;
    END
  `;
}
