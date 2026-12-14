/**
 * generation_jobs helpers — durable record of each pipeline stage run.
 * The full orchestrator (later milestones) builds on these primitives.
 */
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database';
import type { GenerationJob, GenerationJobStage } from '../types';

export function createJob(projectId: string, stage: GenerationJobStage): GenerationJob {
  const db  = getDb();
  const id  = uuidv4();
  const now = new Date().toISOString();

  // One active job per (project, stage): cancel any stale queued/processing row.
  db.prepare(
    `UPDATE generation_jobs SET status = 'cancelled', completed_at = ?, updated_at = ?
     WHERE project_id = ? AND stage = ? AND status IN ('queued','processing')`,
  ).run(now, now, projectId, stage);

  db.prepare(
    `INSERT INTO generation_jobs (id, project_id, stage, status, attempts, started_at, created_at, updated_at)
     VALUES (?, ?, ?, 'processing', 1, ?, ?, ?)`,
  ).run(id, projectId, stage, now, now, now);

  return db.prepare(`SELECT * FROM generation_jobs WHERE id = ?`).get(id) as GenerationJob;
}

export function completeJob(jobId: string, payload?: unknown): void {
  const db  = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE generation_jobs
       SET status = 'completed', progress_percent = 100,
           payload_json = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(payload === undefined ? null : JSON.stringify(payload), now, now, jobId);
}

export function failJob(jobId: string, message: string): void {
  const db  = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE generation_jobs
       SET status = 'failed', error_message = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(message.slice(0, 4000), now, now, jobId);
}

export function latestJob(projectId: string, stage: GenerationJobStage): GenerationJob | undefined {
  return getDb()
    .prepare(`SELECT * FROM generation_jobs WHERE project_id = ? AND stage = ? ORDER BY created_at DESC LIMIT 1`)
    .get(projectId, stage) as GenerationJob | undefined;
}
