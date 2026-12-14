/**
 * Run database migrations.
 * All statements are additive and idempotent:
 *   - CREATE TABLE/INDEX/TRIGGER use IF NOT EXISTS.
 *   - ALTER TABLE ADD COLUMN statements are guarded by existing-column checks,
 *     because SQLite has no "ADD COLUMN IF NOT EXISTS".
 */

import type Database from 'better-sqlite3';
import { getDb, closeDb } from './database';
import {
  CREATE_PROJECTS_TABLE,
  CREATE_CHARACTERS_TABLE,
  CREATE_SCENES_TABLE,
  CREATE_VIDEO_JOBS_TABLE,
  CREATE_GENERATION_JOBS_TABLE,
  INDEXES,
  MIGRATION_V2_COLUMNS,
  makeUpdatedAtTrigger,
} from './schema';

function tableColumns(db: Database.Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(rows.map(r => r.name));
}

function runColumnMigrations(db: Database.Database): void {
  for (const [table, statements] of Object.entries(MIGRATION_V2_COLUMNS)) {
    const existing = tableColumns(db, table);
    for (const stmt of statements) {
      // Extract column name after "ADD COLUMN " (and before any type/CONSTRAINT text)
      const match = stmt.match(/ADD COLUMN\s+([a-z_]+)/i);
      if (!match) continue;
      const col = match[1];
      if (existing.has(col)) continue;
      try {
        db.exec(stmt);
      } catch (err) {
        // If another guard raced us (duplicate column), ignore only that case.
        const msg = (err as Error).message ?? '';
        if (!msg.includes('duplicate column name')) {
          throw err;
        }
      }
    }
  }
}

export function runMigrations(): void {
  const db = getDb();

  const tables = [
    CREATE_PROJECTS_TABLE,
    CREATE_CHARACTERS_TABLE,
    CREATE_SCENES_TABLE,
    CREATE_VIDEO_JOBS_TABLE,
    CREATE_GENERATION_JOBS_TABLE,
  ];

  const triggers = [
    makeUpdatedAtTrigger('projects'),
    makeUpdatedAtTrigger('characters'),
    makeUpdatedAtTrigger('scenes'),
    makeUpdatedAtTrigger('video_jobs'),
    makeUpdatedAtTrigger('generation_jobs'),
  ];

  const migrate = db.transaction(() => {
    for (const sql of tables) db.exec(sql);
    for (const sql of INDEXES) db.exec(sql);
    for (const sql of triggers) db.exec(sql);
    runColumnMigrations(db);
  });

  migrate();
  console.log('[migrate] Database schema is up to date.');
}

// Allow running directly: ts-node src/db/migrate.ts
if (require.main === module) {
  try {
    runMigrations();
  } finally {
    closeDb();
  }
}
