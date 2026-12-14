/**
 * Run database migrations.
 * Safe to run multiple times — all statements use IF NOT EXISTS.
 */

import { getDb, closeDb } from './database';
import {
  CREATE_PROJECTS_TABLE,
  CREATE_CHARACTERS_TABLE,
  CREATE_SCENES_TABLE,
  CREATE_VIDEO_JOBS_TABLE,
  INDEXES,
  makeUpdatedAtTrigger,
} from './schema';

export function runMigrations(): void {
  const db = getDb();

  const tables = [
    CREATE_PROJECTS_TABLE,
    CREATE_CHARACTERS_TABLE,
    CREATE_SCENES_TABLE,
    CREATE_VIDEO_JOBS_TABLE,
  ];

  const triggers = [
    makeUpdatedAtTrigger('projects'),
    makeUpdatedAtTrigger('characters'),
    makeUpdatedAtTrigger('scenes'),
    makeUpdatedAtTrigger('video_jobs'),
  ];

  const migrate = db.transaction(() => {
    for (const sql of tables) {
      db.exec(sql);
    }
    for (const sql of INDEXES) {
      db.exec(sql);
    }
    for (const sql of triggers) {
      db.exec(sql);
    }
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
