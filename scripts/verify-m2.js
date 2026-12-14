/**
 * Milestone 2 verification — tests all new API endpoints and existing ones.
 * Run: node scripts/verify-m2.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const RESULTS = [];
let PASS = 0, FAIL = 0;

function record(name, ok, detail) {
  const tag = ok ? 'PASS' : 'FAIL';
  if (ok) PASS++; else FAIL++;
  const line = `[${tag}] ${name}${detail ? '\n       ' + detail : ''}`;
  RESULTS.push(line);
  console.log(line);
}

function req(opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request(opts, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve({ s: res.statusCode, b: JSON.parse(d), raw: d }); }
        catch { resolve({ s: res.statusCode, b: null, raw: d }); }
      });
    });
    r.on('error', reject);
    if (body) {
      const s = JSON.stringify(body);
      r.setHeader('Content-Type', 'application/json');
      r.setHeader('Content-Length', Buffer.byteLength(s));
      r.write(s);
    }
    r.end();
  });
}

const GET = p => req({ hostname: 'localhost', port: 3001, path: p, method: 'GET' });
const POST = (p, b) => req({ hostname: 'localhost', port: 3001, path: p, method: 'POST' }, b);
const PATC = (p, b) => req({ hostname: 'localhost', port: 3001, path: p, method: 'PATCH' }, b);
const DEL = p => req({ hostname: 'localhost', port: 3001, path: p, method: 'DELETE' });

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Milestone 2 — API Verification');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Foundation still works ────────────────────────────────────────────
  console.log('── 1. FOUNDATION ───────────────────────────────────');
  try {
    const r = await GET('/api/health');
    record('Health check still passing', r.s === 200 && r.b?.success, r.raw);
  } catch (e) { record('Health check', false, e.message); }

  try {
    const r = await GET('/api/dashboard');
    record('Dashboard still passing', r.s === 200 && r.b?.success, '');
  } catch (e) { record('Dashboard', false, e.message); }

  // ── 2. Full project CRUD ─────────────────────────────────────────────────
  console.log('\n── 2. PROJECT CRUD ─────────────────────────────────');
  let projId = null;
  try {
    const r = await POST('/api/projects', {
      title: 'M2 Test Project',
      description: 'Milestone 2 verification',
      story_text: 'Chapter one.\n\nThe hero sets out on a journey across the mountains.\n\nAt dusk, they reach the ancient gate.',
      style: 'illustrated',
    });
    record('POST /api/projects → 201', r.s === 201, '');
    projId = r.b?.data?.id;
    record('Project created with story_text', !!r.b?.data?.story_text, r.b?.data?.story_text?.slice(0, 30));
  } catch (e) { record('POST /api/projects', false, e.message); }

  if (projId) {
    const r = await PATC(`/api/projects/${projId}`, { title: 'M2 Test Project (Updated)', style: 'watercolor' });
    record('PATCH title + style', r.s === 200 && r.b?.data?.title === 'M2 Test Project (Updated)', r.b?.data?.title);
  }

  // ── 3. Character CRUD (no image) ─────────────────────────────────────────
  console.log('\n── 3. CHARACTER CRUD ───────────────────────────────');
  let charId = null;
  if (projId) {
    try {
      const r = await POST('/api/characters', {
        project_id: projId,
        name: 'The Hero',
        description: 'Main protagonist',
        appearance_notes: 'Tall, dark hair, green eyes, brown leather armour, carries a wooden staff',
      });
      record('POST /api/characters → 201', r.s === 201, '');
      record('appearance_notes stored', r.b?.data?.appearance_notes?.includes('green eyes'), r.b?.data?.appearance_notes);
      record('reference_image_path is null (no upload)', r.b?.data?.reference_image_path === null, '');
      charId = r.b?.data?.id;
    } catch (e) { record('POST /api/characters', false, e.message); }

    if (charId) {
      const r = await PATC(`/api/characters/${charId}`, { appearance_notes: 'Tall, dark hair, green eyes, silver armour' });
      record('PATCH character appearance_notes', r.s === 200 && r.b?.data?.appearance_notes?.includes('silver'), r.b?.data?.appearance_notes);

      const r2 = await GET(`/api/characters?project_id=${projId}`);
      record('GET characters by project_id', r2.s === 200 && r2.b?.data?.length >= 1, `count=${r2.b?.data?.length}`);
    }
  }

  // ── 4. Scene CRUD ────────────────────────────────────────────────────────
  console.log('\n── 4. SCENE CRUD ───────────────────────────────────');
  let scene1Id = null, scene2Id = null;
  if (projId) {
    try {
      const r = await POST('/api/scenes', {
        project_id: projId, scene_order: 1,
        narration_text: 'The hero sets out on a journey.',
        image_prompt: 'A lone hero with a staff walking through mountains at dawn, illustrated style',
      });
      record('POST /api/scenes → 201', r.s === 201, '');
      record('Scene status = pending', r.b?.data?.status === 'pending', '');
      scene1Id = r.b?.data?.id;
    } catch (e) { record('POST /api/scenes', false, e.message); }

    try {
      const r = await POST('/api/scenes', {
        project_id: projId, scene_order: 2,
        narration_text: 'At dusk, they reach the ancient gate.',
        image_prompt: 'A massive ancient stone gate glowing at dusk, illustrated style',
      });
      record('POST second scene → 201', r.s === 201, '');
      scene2Id = r.b?.data?.id;
    } catch (e) { record('POST second scene', false, e.message); }

    // Update scene narration
    if (scene1Id) {
      const r = await PATC(`/api/scenes/${scene1Id}`, { narration_text: 'The brave hero sets out alone.' });
      record('PATCH scene narration', r.s === 200 && r.b?.data?.narration_text?.includes('brave'), r.b?.data?.narration_text);
    }

    // List scenes
    const r = await GET(`/api/scenes?project_id=${projId}`);
    record('GET scenes ordered by scene_order', r.s === 200 && r.b?.data?.length === 2, `count=${r.b?.data?.length}`);
    record('Scene order preserved', r.b?.data?.[0]?.scene_order === 1 && r.b?.data?.[1]?.scene_order === 2, '');
  }

  // ── 5. Bulk create scenes ────────────────────────────────────────────────
  console.log('\n── 5. BULK SCENE CREATE ────────────────────────────');
  let bulkProjId = null;
  try {
    const rp = await POST('/api/projects', { title: 'Bulk Scene Test', style: 'anime' });
    bulkProjId = rp.b?.data?.id;
    const r = await POST('/api/scenes/bulk', {
      project_id: bulkProjId,
      scenes: [
        { scene_order: 1, narration_text: 'Part one of the story begins here.' },
        { scene_order: 2, narration_text: 'The middle of the adventure unfolds.' },
        { scene_order: 3, narration_text: 'The final chapter arrives at last.' },
      ],
    });
    record('POST /api/scenes/bulk → 201', r.s === 201, `created=${r.b?.data?.length}`);
    record('Bulk creates correct count', r.b?.data?.length === 3, '');
  } catch (e) { record('Bulk scene create', false, e.message); }

  // ── 6. Scene reorder ─────────────────────────────────────────────────────
  console.log('\n── 6. SCENE REORDER ────────────────────────────────');
  if (projId && scene1Id && scene2Id) {
    try {
      const r = await PATC('/api/scenes/reorder', {
        project_id: projId,
        order: [
          { id: scene1Id, scene_order: 2 },
          { id: scene2Id, scene_order: 1 },
        ],
      });
      record('PATCH /api/scenes/reorder → 200', r.s === 200, `count=${r.b?.data?.length}`);
      const newOrder = r.b?.data;
      record('Reorder swapped correctly', newOrder?.[0]?.id === scene2Id && newOrder?.[1]?.id === scene1Id, '');
    } catch (e) { record('Scene reorder', false, e.message); }
  }

  // ── 7. Video jobs ────────────────────────────────────────────────────────
  console.log('\n── 7. VIDEO JOBS ───────────────────────────────────');
  let jobId = null;
  if (projId) {
    try {
      const r = await POST('/api/video-jobs', { project_id: projId });
      record('POST /api/video-jobs → 201', r.s === 201, '');
      record('Job status = queued', r.b?.data?.status === 'queued', r.b?.data?.status);
      record('Job progress = 0', r.b?.data?.progress_percent === 0, String(r.b?.data?.progress_percent));
      jobId = r.b?.data?.id;
    } catch (e) { record('POST /api/video-jobs', false, e.message); }

    if (jobId) {
      const r = await GET(`/api/video-jobs?project_id=${projId}`);
      record('GET /api/video-jobs by project → 200', r.s === 200, `count=${r.b?.data?.length}`);

      // Duplicate job blocked
      const r2 = await POST('/api/video-jobs', { project_id: projId });
      record('Duplicate active job → 409', r2.s === 409, r2.raw);
    }
  }

  // ── 8. Validation ────────────────────────────────────────────────────────
  console.log('\n── 8. VALIDATION ───────────────────────────────────');
  const r1 = await POST('/api/projects', {});
  record('Missing title → 400', r1.s === 400, r1.raw);

  const r2 = await POST('/api/characters', { name: 'Orphan' });
  record('Character missing project_id → 400', r2.s === 400, r2.raw);

  const r3 = await POST('/api/scenes/bulk', { project_id: projId, scenes: [] });
  record('Bulk with empty scenes array → 400', r3.s === 400, r3.raw);

  // ── 9. Vite proxy ────────────────────────────────────────────────────────
  console.log('\n── 9. VITE PROXY ───────────────────────────────────');
  try {
    const r = await req({ hostname: 'localhost', port: 5173, path: '/api/health', method: 'GET' });
    record('Frontend proxies /api to backend', r.s === 200, `status=${r.s}`);
  } catch (e) { record('Vite proxy', false, e.message); }

  // ── 10. Cleanup ──────────────────────────────────────────────────────────
  console.log('\n── 10. CLEANUP ─────────────────────────────────────');
  if (projId) { const r = await DEL(`/api/projects/${projId}`); record('Delete test project', r.s === 200, ''); }
  if (bulkProjId) { const r = await DEL(`/api/projects/${bulkProjId}`); record('Delete bulk test project', r.s === 200, ''); }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS + FAIL} total`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Milestone 2 Verification',
    `Timestamp: ${new Date().toISOString()}`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS + FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');
  fs.writeFileSync(path.join(__dirname, '..', 'verify-m2-results.txt'), report);
  console.log('Results saved to verify-m2-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Unexpected:', e); process.exit(1); });
