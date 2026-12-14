/**
 * SQL DDL statements for every table.
 * Run once via migrate.ts; subsequent runs are idempotent (IF NOT EXISTS).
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

// Indexes
export const INDEXES = [
  `CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_scenes_project     ON scenes(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_scenes_order       ON scenes(project_id, scene_order)`,
  `CREATE INDEX IF NOT EXISTS idx_video_jobs_project ON video_jobs(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_projects_status    ON projects(status)`,
];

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
