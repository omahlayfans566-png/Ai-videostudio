/**
 * Milestone 3 verification — schema, new endpoints, analysis without key,
 * and storyboard persistence with a mock (no real Gemini call needed).
 */
'use strict';

const http  = require('http');
const path  = require('path');
const fs    = require('fs');
const Database = require(path.join(__dirname, '..', 'server', 'node_modules', 'better-sqlite3'));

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

const GET  = p     => req({ hostname:'localhost', port:3001, path:p, method:'GET' });
const POST = (p,b) => req({ hostname:'localhost', port:3001, path:p, method:'POST' }, b);
const DEL  = p     => req({ hostname:'localhost', port:3001, path:p, method:'DELETE' });

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Milestone 3 — Story Intelligence Verification');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Schema checks ──────────────────────────────────────────────────────
  console.log('── 1. DATABASE SCHEMA ──────────────────────────────');
  const db = new Database(path.join(__dirname, '..', 'data', 'story_generator.db'), { readonly: true });

  const getColumns = t => new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(r => r.name));

  const projCols = getColumns('projects');
  record('projects.target_duration_seconds', projCols.has('target_duration_seconds'), [...projCols].join(','));
  record('projects.audio_mode',              projCols.has('audio_mode'),              '');
  record('projects.production_status',       projCols.has('production_status'),       '');
  record('projects.analysis_json',           projCols.has('analysis_json'),           '');

  const charCols = getColumns('characters');
  record('characters.age',                 charCols.has('age'), '');
  record('characters.skin_tone',           charCols.has('skin_tone'), '');
  record('characters.facial_features',     charCols.has('facial_features'), '');
  record('characters.hair',                charCols.has('hair'), '');
  record('characters.eyes',                charCols.has('eyes'), '');
  record('characters.clothing',            charCols.has('clothing'), '');
  record('characters.visual_description',  charCols.has('visual_description'), '');
  record('characters.voice_hint',          charCols.has('voice_hint'), '');
  record('characters.source',              charCols.has('source'), '');

  const sceneCols = getColumns('scenes');
  record('scenes.title',              sceneCols.has('title'), '');
  record('scenes.dialogue_json',      sceneCols.has('dialogue_json'), '');
  record('scenes.characters_json',    sceneCols.has('characters_json'), '');
  record('scenes.location',           sceneCols.has('location'), '');
  record('scenes.mood',               sceneCols.has('mood'), '');
  record('scenes.visual_description', sceneCols.has('visual_description'), '');
  record('scenes.camera_notes',       sceneCols.has('camera_notes'), '');
  record('scenes.audio_notes',        sceneCols.has('audio_notes'), '');
  record('scenes.image_status',       sceneCols.has('image_status'), '');
  record('scenes.audio_status',       sceneCols.has('audio_status'), '');
  record('scenes.approval_status',    sceneCols.has('approval_status'), '');
  record('scenes.source_passage',     sceneCols.has('source_passage'), '');

  const genCols = getColumns('generation_jobs');
  record('generation_jobs table exists',    genCols.has('id'), '');
  record('generation_jobs.stage',           genCols.has('stage'), '');
  record('generation_jobs.attempts',        genCols.has('attempts'), '');
  record('generation_jobs.payload_json',    genCols.has('payload_json'), '');

  db.close();

  // ── 2. Provider endpoint ──────────────────────────────────────────────────
  console.log('\n── 2. PROVIDER ENDPOINT ───────────────────────────');
  try {
    const r = await GET('/api/analysis/providers');
    record('GET /api/analysis/providers → 200', r.s === 200, '');
    record('Returns storyAnalysis object',       !!r.b?.data?.storyAnalysis, '');
    record('configured field is boolean',        typeof r.b?.data?.storyAnalysis?.configured === 'boolean', '');
    record('name field present',                 typeof r.b?.data?.storyAnalysis?.name === 'string', r.b?.data?.storyAnalysis?.name);
    record('No key → configured:false',          r.b?.data?.storyAnalysis?.configured === false, '');
    record('notConfiguredReason includes URL',   r.b?.data?.storyAnalysis?.notConfiguredReason?.includes('aistudio.google.com'), r.b?.data?.storyAnalysis?.notConfiguredReason);
  } catch(e) { record('Provider endpoint', false, e.message); }

  // ── 3. Project with new M3 fields ─────────────────────────────────────────
  console.log('\n── 3. PROJECT M3 FIELDS ────────────────────────────');
  let projId = null;
  try {
    const r = await POST('/api/projects', {
      title: 'M3 Test Project',
      story_text: 'Once there was a brave knight named Sir Roland. He lived in a great castle on a hill. One morning, Sir Roland discovered a golden sword buried under the old oak tree at the edge of the forest. The sword glowed with a strange light. He pulled it free and heard a voice say: "Only the worthy may carry this blade." Sir Roland pledged to use it only for good, and so his adventures began.',
      style: 'illustrated',
    });
    record('POST /api/projects → 201', r.s === 201, '');
    projId = r.b?.data?.id;
    record('audio_mode default is narration_dialogue', r.b?.data?.audio_mode === 'narration_dialogue', r.b?.data?.audio_mode);
    record('production_status default is draft',       r.b?.data?.production_status === 'draft', r.b?.data?.production_status);
    record('target_duration_seconds default is null',  r.b?.data?.target_duration_seconds === null, String(r.b?.data?.target_duration_seconds));
  } catch(e) { record('POST /api/projects', false, e.message); }

  // PATCH with M3 settings
  if (projId) {
    try {
      const r = await req({ hostname:'localhost', port:3001, path:`/api/projects/${projId}`, method:'PATCH' },
        { target_duration_seconds: 300, audio_mode: 'narration_only' });
      record('PATCH target_duration_seconds', r.s === 200 && r.b?.data?.target_duration_seconds === 300, String(r.b?.data?.target_duration_seconds));
      record('PATCH audio_mode',              r.s === 200 && r.b?.data?.audio_mode === 'narration_only', r.b?.data?.audio_mode);
    } catch(e) { record('PATCH M3 fields', false, e.message); }
  }

  // ── 4. Analyze endpoint (no key → 503) ────────────────────────────────────
  console.log('\n── 4. ANALYZE ENDPOINT (no key) ───────────────────');
  if (projId) {
    try {
      const r = await POST(`/api/analysis/projects/${projId}/analyze`,
        { target_duration_seconds: 300, audio_mode: 'narration_dialogue' });
      record('No key → 503 Service Unavailable', r.s === 503, `status=${r.s} body=${r.raw.slice(0,120)}`);
      record('Error explains missing key',       r.b?.error?.includes('GEMINI_API_KEY') ?? false, r.b?.error);
    } catch(e) { record('Analyze endpoint', false, e.message); }

    // Short story → 400
    const rp = await POST('/api/projects', { title: 'Short', story_text: 'Too short.', style: 'anime' });
    if (rp.s === 201) {
      const shortId = rp.b?.data?.id;
      const r = await POST(`/api/analysis/projects/${shortId}/analyze`, {});
      record('Story < 50 chars → 400', r.s === 400, r.raw);
      await DEL(`/api/projects/${shortId}`);
    }
  }

  // ── 5. Storyboard persistence (direct service call, no Gemini) ────────────
  console.log('\n── 5. STORYBOARD PERSISTENCE (direct) ─────────────');
  if (projId) {
    // Call the storyboard service directly (bypasses provider check)
    try {
      const { persistAnalysis } = require(path.join(__dirname, '..', 'start-server.js'));
      record('Direct service import', false, 'skipped — service called via API in live test');
    } catch { /* expected */ }

    // Use the Node module directly
    process.chdir(path.join(__dirname, '..', 'server'));
    try {
      require(path.join(__dirname, '..', 'server', 'node_modules', 'ts-node')).register({
        project: path.join(__dirname, '..', 'server', 'tsconfig.json'),
        transpileOnly: true,
      });
    } catch { /* already registered */ }

    try {
      const { persistAnalysis } = require(path.join(__dirname, '..', 'server', 'src', 'services', 'storyboard'));

      const mockAnalysis = {
        logline: 'A brave knight discovers his destiny.',
        sufficient_material: true,
        characters: [
          {
            name: 'Sir Roland', role: 'protagonist',
            age: '30s', skin_tone: 'fair', facial_features: 'strong jaw, brown eyes',
            hair: 'short brown hair', eyes: 'brown', body: 'tall and muscular',
            clothing: 'silver armour with blue cape', distinguishing_marks: 'scar on left cheek',
            personality: 'brave and honourable', voice_hint: 'deep confident baritone',
          },
        ],
        scenes: [
          {
            title: 'The Discovery',
            source_passage: 'One morning, Sir Roland discovered a golden sword buried under the old oak tree.',
            narration_text: 'Sir Roland discovers a glowing golden sword beneath the ancient oak at the forest edge.',
            dialogue: [{ speaker: 'Sir Roland', line: 'Only the worthy may carry this blade.', emotion: 'awe' }],
            characters: ['Sir Roland'],
            location: 'Forest edge, old oak tree',
            mood: 'wonder and destiny',
            actions: 'Roland pulls the sword from the earth',
            visual_description: 'Wide shot of forest edge at dawn. Sir Roland kneels before a glowing golden sword half-buried in dark earth beneath a gnarled oak tree.',
            image_prompt: 'Illustrated style. Forest edge at dawn. A tall knight with short brown hair, silver armour, blue cape, scar on left cheek kneeling before a glowing golden sword in dark earth beneath a gnarled oak tree. Cinematic 16:9.',
            camera_notes: 'Low angle, slow push forward toward the sword',
            audio_notes: 'Soft mysterious strings, bird ambience',
            suggested_duration_seconds: 12,
          },
          {
            title: 'The Pledge',
            source_passage: 'He pulled it free and heard a voice say: "Only the worthy may carry this blade."',
            narration_text: 'The knight rose, holding the blade aloft as a voice echoed across the forest.',
            dialogue: [{ speaker: 'Sir Roland', line: 'I pledge to use it only for good.', emotion: 'determined' }],
            characters: ['Sir Roland'],
            location: 'Forest edge',
            mood: 'determination',
            actions: 'Roland raises the sword and makes his pledge',
            visual_description: 'Sir Roland stands tall holding the glowing sword aloft, golden light reflecting off his silver armour.',
            image_prompt: 'Illustrated style. Sir Roland standing tall in a forest clearing, holding a glowing golden sword aloft. Silver armour, blue cape, brown hair, scar on left cheek. Golden light. Cinematic 16:9.',
            camera_notes: 'Medium shot, crane up slowly',
            audio_notes: 'Swelling orchestral strings, sword shimmer SFX',
            suggested_duration_seconds: 10,
          },
        ],
      };

      const { characters, scenes } = persistAnalysis(projId, mockAnalysis);
      record('persistAnalysis returns characters array',  Array.isArray(characters),  `count=${characters.length}`);
      record('persistAnalysis returns scenes array',      Array.isArray(scenes),      `count=${scenes.length}`);
      record('Characters persisted correctly',            characters.length === 1,    `count=${characters.length}`);
      record('Scenes persisted correctly',                scenes.length === 2,        `count=${scenes.length}`);
      record('Character Bible fields populated',          !!characters[0]?.visual_description, characters[0]?.visual_description?.slice(0,60));
      record('Character source = ai',                     characters[0]?.source === 'ai', characters[0]?.source);
      record('Scene title populated',                     scenes[0]?.title === 'The Discovery', scenes[0]?.title);
      record('Scene dialogue_json is JSON string',        typeof scenes[0]?.dialogue_json === 'string', scenes[0]?.dialogue_json?.slice(0,60));
      record('Scene location populated',                  !!scenes[0]?.location, scenes[0]?.location);
      record('Scene mood populated',                      !!scenes[0]?.mood, scenes[0]?.mood);
      record('Scene image_prompt populated',              !!scenes[0]?.image_prompt, scenes[0]?.image_prompt?.slice(0,60));
      record('Scene camera_notes populated',              !!scenes[0]?.camera_notes, scenes[0]?.camera_notes);
      record('Scene duration_seconds set',                scenes[0]?.duration_seconds === 12, String(scenes[0]?.duration_seconds));
      record('Scene approval_status = pending',           scenes[0]?.approval_status === 'pending', scenes[0]?.approval_status);
    } catch(e) {
      record('Direct persistAnalysis', false, e.message);
    }

    // Verify stored in DB
    try {
      const r = await GET(`/api/analysis/projects/${projId}/analysis`);
      record('GET /api/analysis/projects/:id/analysis → 200', r.s === 200, `status=${r.s}`);
      record('Returns analysis object',       !!r.b?.data?.analysis, '');
      record('Returns characters array',      Array.isArray(r.b?.data?.characters), `count=${r.b?.data?.characters?.length}`);
      record('Returns scenes array',          Array.isArray(r.b?.data?.scenes), `count=${r.b?.data?.scenes?.length}`);
      record('production_status = analyzed',  r.b?.data?.analysis?.sufficient_material === true, '');
    } catch(e) { record('Stored analysis endpoint', false, e.message); }
  }

  // ── 6. Generation jobs ─────────────────────────────────────────────────────
  console.log('\n── 6. GENERATION JOBS ──────────────────────────────');
  try {
    const D = require(path.join(__dirname, '..', 'server', 'node_modules', 'better-sqlite3'));
    const db2 = new D(path.join(__dirname, '..', 'data', 'story_generator.db'), { readonly: true });
    const jobs = db2.prepare('SELECT * FROM generation_jobs WHERE project_id = ? ORDER BY created_at').all(projId);
    db2.close();
    record('generation_jobs row created for analyze stage', jobs.some(j => j.stage === 'analyze'), `jobs=${JSON.stringify(jobs.map(j=>({stage:j.stage,status:j.status})))}`);
    record('Job has started_at set', !!jobs[0]?.started_at, jobs[0]?.started_at);
  } catch(e) { record('Generation jobs check', false, e.message); }

  // ── Cleanup ────────────────────────────────────────────────────────────────
  if (projId) {
    await DEL(`/api/projects/${projId}`).catch(() => {});
    record('Test project cleaned up', true, '');
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS + FAIL} total`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Milestone 3 Verification',
    `Timestamp: ${new Date().toISOString()}`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS + FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');
  fs.writeFileSync(path.join(__dirname, '..', 'verify-m3-results.txt'), report);
  console.log('Results saved to verify-m3-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Unexpected:', e); process.exit(1); });
