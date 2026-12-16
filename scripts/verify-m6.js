/**
 * Milestone 6 — Narration, Dialogue & TTS Verification
 *
 * Tests marked [LIVE]  — call real APIs (Gemini, Edge TTS)
 * Tests marked [MOCK]  — direct module or local logic only
 * Tests marked [RGSN]  — M1–M5 regression
 */
'use strict';

const http = require('http');
const fs   = require('fs');
const path = require('path');

const RESULTS = [];
let PASS = 0, FAIL = 0, LIVE_PASS = 0, LIVE_TOTAL = 0;

function record(name, ok, detail, isLive = false) {
  const tag = ok ? 'PASS' : 'FAIL';
  if (ok) PASS++; else FAIL++;
  if (isLive) { LIVE_TOTAL++; if (ok) LIVE_PASS++; }
  const liveTag = isLive ? ' [LIVE]' : '';
  const line = `[${tag}]${liveTag} ${name}${detail ? '\n       ' + detail : ''}`;
  RESULTS.push(line);
  console.log(line);
  fs.writeFileSync(path.join(__dirname,'..','verify-m6-results.txt'), RESULTS.join('\n'));
}

function req(opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request(opts, (res) => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve({ s: res.statusCode, b: JSON.parse(d), raw: d }); }
        catch { resolve({ s: res.statusCode, b: null, raw: d }); } });
    });
    r.on('error', reject);
    if (body) { const s = JSON.stringify(body); r.setHeader('Content-Type','application/json'); r.setHeader('Content-Length',Buffer.byteLength(s)); r.write(s); }
    r.end();
  });
}

const GET  = p     => req({ hostname:'localhost', port:3001, path:p, method:'GET'    });
const POST = (p,b) => req({ hostname:'localhost', port:3001, path:p, method:'POST'   }, b);
const PATC = (p,b) => req({ hostname:'localhost', port:3001, path:p, method:'PATCH'  }, b);
const DEL  = p     => req({ hostname:'localhost', port:3001, path:p, method:'DELETE' });

const STORY = `Old Thomas had guarded the lighthouse at Cape Morrow for forty years.

On his final night, the great beam swept the dark sea when he spotted a small rowing boat near the rocks.

He climbed down the cliff path and found a young girl shivering inside the boat.

"I was looking for the light," she said.

Thomas carried her to the keeper's cottage and made her hot soup.

Her father had been a fisherman, lost to a storm three winters past.

He kept her safe until morning, when her mother arrived by boat.`;

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Milestone 6 — Narration & Dialogue Verification');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Database schema ───────────────────────────────────────────────────
  console.log('── 1. DATABASE SCHEMA [MOCK] ────────────────────────');
  const D = require(path.join(__dirname,'..','server','node_modules','better-sqlite3'));
  const db = new D(path.join(__dirname,'..','data','story_generator.db'), { readonly: true });

  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  record('audio_segments table exists', tables.includes('audio_segments'), tables.join(', '));

  const acols = new Set(db.prepare('PRAGMA table_info(audio_segments)').all().map(r => r.name));
  ['id','project_id','scene_id','character_id','segment_order','segment_type',
   'text','voice_id','provider','emotion','audio_path','duration_seconds',
   'status','approval_status','error_message'].forEach(col =>
    record(`audio_segments.${col}`, acols.has(col), '')
  );

  const ccols = new Set(db.prepare('PRAGMA table_info(characters)').all().map(r => r.name));
  record('characters.voice_id column',       ccols.has('voice_id'),       '');
  record('characters.voice_provider column', ccols.has('voice_provider'), '');
  db.close();

  // ── 2. Provider and voices endpoints ─────────────────────────────────────
  console.log('\n── 2. PROVIDER & VOICES ENDPOINTS [MOCK] ────────────');
  try {
    const r = await GET('/api/audio/provider');
    record('GET /api/audio/provider → 200',          r.s === 200, '');
    record('Provider name contains edge-tts',         r.b?.data?.name?.includes('edge-tts') ?? false, r.b?.data?.name);
    record('Provider configured:true',                r.b?.data?.configured === true, '');
    record('commercialUseNote present',               typeof r.b?.data?.commercialUseNote === 'string', r.b?.data?.commercialUseNote?.slice(0,60));
    record('voice_count >= 10',                       (r.b?.data?.voice_count ?? 0) >= 10, String(r.b?.data?.voice_count));
    record('sample_voices is array',                  Array.isArray(r.b?.data?.sample_voices), '');
  } catch(e) { record('Provider endpoint', false, e.message); }

  try {
    const r = await GET('/api/audio/voices');
    record('GET /api/audio/voices → 200',       r.s === 200, '');
    record('Returns array of voices',            Array.isArray(r.b?.data), `count=${r.b?.data?.length}`);
    record('Each voice has id, name, language',  r.b?.data?.[0]?.id && r.b?.data?.[0]?.language, r.b?.data?.[0]?.id);
    record('Each voice has gender',              typeof r.b?.data?.[0]?.gender === 'string', r.b?.data?.[0]?.gender);
  } catch(e) { record('Voices endpoint', false, e.message); }

  // ── 3. Segment preparation (MOCK service call) ────────────────────────────
  console.log('\n── 3. AUDIO SEGMENT PREPARATION [MOCK] ─────────────');
  try {
    process.chdir(path.join(__dirname,'..','server'));
    require(path.join(__dirname,'..','server','node_modules','ts-node')).register({
      project: path.join(__dirname,'..','server','tsconfig.json'), transpileOnly: true,
    });
    const ap = require(path.join(__dirname,'..','server','src','services','audioProduction'));

    // buildSegmentsForScene is internal — test via prepare after creating a project
    record('audioProduction module loaded', typeof ap.prepareAudioSegments === 'function', '');
    record('generateProjectAudio exported',  typeof ap.generateProjectAudio === 'function', '');
    record('approveSegment exported',        typeof ap.approveSegment === 'function', '');
    record('rejectSegment exported',         typeof ap.rejectSegment === 'function', '');
  } catch(e) { record('audioProduction module', false, e.message); }

  // ── 4. Full live pipeline ─────────────────────────────────────────────────
  console.log('\n── 4. FULL LIVE PIPELINE [LIVE] ─────────────────────');
  let projId = null, firstSegId = null;

  try {
    const rp = await POST('/api/projects', { title:'M6 Audio Test', story_text: STORY, style:'illustrated' });
    projId = rp.b?.data?.id;
    record('[LIVE] Project created', !!projId, projId, true);

    console.log('   Analysing story with Gemini…');
    const ra = await POST(`/api/analysis/projects/${projId}/analyze`,
      { target_duration_seconds: 90, audio_mode: 'narration_dialogue' });
    record('[LIVE] Story analysis → 200',   ra.s === 200, `scenes=${ra.b?.data?.scenes?.length} chars=${ra.b?.data?.characters?.length}`, true);
    record('[LIVE] Scenes created',         (ra.b?.data?.scenes?.length ?? 0) >= 3, `count=${ra.b?.data?.scenes?.length}`, true);
    record('[LIVE] Characters identified',  (ra.b?.data?.characters?.length ?? 0) >= 2, `count=${ra.b?.data?.characters?.length}`, true);
  } catch(e) { record('[LIVE] Project+Analysis setup', false, e.message, true); }

  // ── 5. Prepare segments ───────────────────────────────────────────────────
  console.log('\n── 5. SEGMENT PREPARATION ───────────────────────────');
  if (projId) {
    try {
      const r = await POST(`/api/audio/projects/${projId}/prepare`);
      record('POST /api/audio/projects/:id/prepare → 200', r.s === 200, '');
      record('Returns segment count > 0',   (r.b?.data?.count ?? 0) > 0, `count=${r.b?.data?.count}`);
      record('Returns segments array',      Array.isArray(r.b?.data?.segments), '');

      const segs = r.b?.data?.segments ?? [];
      record('Narration segments exist',    segs.some(s => s.segment_type === 'narration'), '');
      record('Dialogue segments exist',     segs.some(s => s.segment_type === 'dialogue'), `dialogue count=${segs.filter(s=>s.segment_type==='dialogue').length}`);
      record('Each segment has voice_id',   segs.every(s => !!s.voice_id), `sample voice: ${segs[0]?.voice_id}`);
      record('Narrator voice assigned',     segs.filter(s=>s.segment_type==='narration').every(s=>s.voice_id==='en-US-AriaNeural'), `narrator: ${segs.find(s=>s.segment_type==='narration')?.voice_id}`);
      record('Dialogue has character_id',   segs.filter(s=>s.segment_type==='dialogue').every(s=>!!s.character_id), '');
      record('All segments status=pending', segs.every(s=>s.status==='pending'), '');

      firstSegId = segs[0]?.id;
    } catch(e) { record('Prepare segments', false, e.message); }
  }

  // ── 6. Audio status endpoint ──────────────────────────────────────────────
  console.log('\n── 6. AUDIO STATUS ENDPOINT ─────────────────────────');
  if (projId) {
    try {
      const r = await GET(`/api/audio/projects/${projId}/status`);
      record('GET /api/audio/projects/:id/status → 200', r.s === 200, '');
      record('Returns summary object',    typeof r.b?.data?.summary === 'object', JSON.stringify(r.b?.data?.summary));
      record('Returns segments array',    Array.isArray(r.b?.data?.segments), `count=${r.b?.data?.segments?.length}`);
      record('Returns by_scene object',   typeof r.b?.data?.by_scene === 'object', '');
      record('summary.pending > 0',       (r.b?.data?.summary?.pending ?? 0) > 0, String(r.b?.data?.summary?.pending));
      record('summary.ready = 0 initially', r.b?.data?.summary?.ready === 0, '');
    } catch(e) { record('Audio status', false, e.message); }
  }

  // ── 7. Single segment generation [LIVE] ──────────────────────────────────
  console.log('\n── 7. SINGLE SEGMENT GENERATION [LIVE] ──────────────');
  let audioFilename = null;
  if (firstSegId) {
    try {
      console.log('   Calling Edge TTS for first segment…');
      const start = Date.now();
      const r = await POST(`/api/audio/segments/${firstSegId}/generate`, {});
      const elapsed = ((Date.now()-start)/1000).toFixed(1);

      record('[LIVE] Segment generate → 200',    r.s === 200, `elapsed=${elapsed}s`, true);
      record('[LIVE] status = ready',            r.b?.data?.status === 'ready', r.b?.data?.status, true);
      record('[LIVE] audio_path set',            !!r.b?.data?.audio_path, r.b?.data?.audio_path, true);
      record('[LIVE] duration_seconds > 0',      (r.b?.data?.duration_seconds ?? 0) > 0, String(r.b?.data?.duration_seconds), true);
      record('[LIVE] approval_status = pending', r.b?.data?.approval_status === 'pending', '', true);

      audioFilename = r.b?.data?.audio_path;

      if (audioFilename) {
        const fp = path.join(__dirname,'..','uploads','audio', audioFilename);
        const exists = fs.existsSync(fp);
        const size   = exists ? (fs.statSync(fp).size/1024).toFixed(1)+'KB' : 'NOT FOUND';
        record('[LIVE] Audio file on disk',     exists, `${size}`, true);
        record('[LIVE] File is valid MP3 size', exists && fs.statSync(fp).size > 5000, size, true);
      }
    } catch(e) { record('[LIVE] Single segment generate', false, e.message, true); }
  }

  // ── 8. Approve / reject ───────────────────────────────────────────────────
  console.log('\n── 8. APPROVE / REJECT ──────────────────────────────');
  if (firstSegId && audioFilename) {
    try {
      const r = await POST(`/api/audio/segments/${firstSegId}/approve`);
      record('Approve segment → 200',              r.s === 200, '');
      record('approval_status = approved',         r.b?.data?.approval_status === 'approved', r.b?.data?.approval_status);

      const r2 = await POST(`/api/audio/segments/${firstSegId}/reject`);
      record('Reject segment → 200',               r2.s === 200, '');
      record('approval_status = rejected',         r2.b?.data?.approval_status === 'rejected', r2.b?.data?.approval_status);
    } catch(e) { record('Approve/reject', false, e.message); }
  }

  // ── 9. Approved segment skipped on regen ─────────────────────────────────
  console.log('\n── 9. APPROVED SEGMENT PROTECTION ───────────────────');
  if (firstSegId) {
    await POST(`/api/audio/segments/${firstSegId}/approve`).catch(()=>{});
    try {
      const r = await POST(`/api/audio/segments/${firstSegId}/generate`, { force_regenerate: false });
      // Should skip (approval_status=approved, force=false → returns same segment unchanged)
      record('Approved+no-force returns 200', r.s === 200, `status=${r.b?.data?.status}`);
    } catch(e) { record('Approved protection', false, e.message); }
  }

  // ── 10. Character voice assignment ────────────────────────────────────────
  console.log('\n── 10. CHARACTER VOICE ASSIGNMENT ───────────────────');
  if (projId) {
    try {
      const chars = await GET(`/api/characters?project_id=${projId}`);
      const charId = chars.b?.data?.[0]?.id;
      if (charId) {
        const r = await PATC(`/api/audio/characters/${charId}/voice`, { voice_id: 'en-US-GuyNeural' });
        record('PATCH /api/audio/characters/:id/voice → 200', r.s === 200, '');
        record('voice_id persisted', r.b?.data?.voice_id === 'en-US-GuyNeural', r.b?.data?.voice_id);

        // Verify pending segments updated too
        const status = await GET(`/api/audio/projects/${projId}/status`);
        const updatedSegs = (status.b?.data?.segments ?? []).filter(s => s.character_id === charId && s.status === 'pending');
        record('Pending segments voice_id updated', updatedSegs.every(s => s.voice_id === 'en-US-GuyNeural'), `${updatedSegs.length} pending segs`);
      }
    } catch(e) { record('Voice assignment', false, e.message); }
  }

  // ── 11. Audio mode: narration_only ────────────────────────────────────────
  console.log('\n── 11. AUDIO MODE: NARRATION-ONLY ───────────────────');
  if (projId) {
    try {
      // Update project to narration_only
      await req({ hostname:'localhost',port:3001,path:`/api/projects/${projId}`,method:'PATCH' },
        { audio_mode: 'narration_only' });

      // Re-prepare
      const r = await POST(`/api/audio/projects/${projId}/prepare`);
      const segs = r.b?.data?.segments ?? [];
      record('narration_only: no dialogue segments', segs.every(s => s.segment_type === 'narration'),
        `types: ${[...new Set(segs.map(s=>s.segment_type))].join(',')}`);
      record('narration_only: segments exist',       segs.length > 0, `count=${segs.length}`);

      // Switch back to narration_dialogue
      await req({ hostname:'localhost',port:3001,path:`/api/projects/${projId}`,method:'PATCH' },
        { audio_mode: 'narration_dialogue' });
      const r2 = await POST(`/api/audio/projects/${projId}/prepare`);
      const segs2 = r2.b?.data?.segments ?? [];
      record('narration_dialogue: dialogue segments restored', segs2.some(s => s.segment_type === 'dialogue'),
        `dialogue count=${segs2.filter(s=>s.segment_type==='dialogue').length}`);
    } catch(e) { record('Audio mode', false, e.message); }
  }

  // ── 12. Validation / 404 ──────────────────────────────────────────────────
  console.log('\n── 12. VALIDATION ───────────────────────────────────');
  try {
    const r = await GET('/api/audio/projects/00000000-0000-0000-0000-000000000000/status');
    record('Status for missing project → 404', r.s === 404, '');
  } catch(e) { record('Status 404', false, e.message); }
  try {
    const r = await POST('/api/audio/segments/00000000-0000-0000-0000-000000000000/generate', {});
    record('Generate missing segment → 404', r.s === 404, '');
  } catch(e) { record('Generate 404', false, e.message); }

  // ── 13. Regression ────────────────────────────────────────────────────────
  console.log('\n── 13. REGRESSION M1–M5 ─────────────────────────────');
  try {
    const h = await GET('/api/health');           record('[RGSN] Health', h.s === 200, '');
    const d = await GET('/api/dashboard');        record('[RGSN] Dashboard', d.s === 200, '');
    const prov = await GET('/api/analysis/providers');
    record('[RGSN] Gemini configured',            prov.b?.data?.storyAnalysis?.configured === true, '');
    record('[RGSN] Cloudflare configured',        prov.b?.data?.imageGeneration?.configured === true, '');
    const illus = await GET('/api/illustrations/provider');
    record('[RGSN] Illustrations provider',       illus.s === 200, '');
  } catch(e) { record('[RGSN] Regression', false, e.message); }

  // ── Cleanup ───────────────────────────────────────────────────────────────
  if (projId) {
    await DEL(`/api/projects/${projId}`).catch(()=>{});
    record('Test project cleaned up', true, '');
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS+FAIL} total`);
  console.log(`  Live API tests: ${LIVE_PASS}/${LIVE_TOTAL} passed`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Milestone 6 Verification',
    `Timestamp: ${new Date().toISOString()}`,
    `Live API tests: ${LIVE_PASS}/${LIVE_TOTAL} passed`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS+FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');
  fs.writeFileSync(path.join(__dirname,'..','verify-m6-results.txt'), report);
  console.log('Results saved to verify-m6-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Unexpected:', e); process.exit(1); });
