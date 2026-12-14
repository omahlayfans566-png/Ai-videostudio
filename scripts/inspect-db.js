/**
 * Utility: inspect database contents.
 * Run: node scripts/inspect-db.js
 */
'use strict';
const path = require('path');
const Database = require(path.join(__dirname, '..', 'server', 'node_modules', 'better-sqlite3'));
const dbPath = path.join(__dirname, '..', 'data', 'story_generator.db');
const db = new Database(dbPath, { readonly: true });

const projects = db.prepare('SELECT id, title, description, status, created_at FROM projects ORDER BY created_at').all();
const chars    = db.prepare('SELECT id, project_id, name FROM characters ORDER BY created_at').all();
const scenes   = db.prepare('SELECT id, project_id, scene_order, status FROM scenes ORDER BY project_id, scene_order').all();
const jobs     = db.prepare('SELECT id, project_id, status FROM video_jobs ORDER BY created_at').all();

console.log('\n=== PROJECTS ===');
projects.forEach(p => console.log(`  ${p.id}  "${p.title}"  [${p.status}]  ${p.created_at}`));

console.log('\n=== CHARACTERS ===');
chars.forEach(c => console.log(`  ${c.id}  project=${c.project_id.slice(0,8)}…  name="${c.name}"`));

console.log('\n=== SCENES ===');
scenes.forEach(s => console.log(`  ${s.id}  project=${s.project_id.slice(0,8)}…  order=${s.scene_order}  [${s.status}]`));

console.log('\n=== VIDEO_JOBS ===');
jobs.forEach(j => console.log(`  ${j.id}  project=${j.project_id.slice(0,8)}…  [${j.status}]`));

console.log(`\nTotals: ${projects.length} projects | ${chars.length} characters | ${scenes.length} scenes | ${jobs.length} video_jobs\n`);
db.close();
