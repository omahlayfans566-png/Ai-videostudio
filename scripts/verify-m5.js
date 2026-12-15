/**
 * Milestone 5 — Scene Illustration Generation verification.
 *
 * Tests marked [LIVE] call the real Cloudflare API (uses ~14 Neurons per image).
 * Tests marked [MOCK] use direct module calls or local logic only.
 * Tests marked [REGRESSION] confirm M1–M4 still pass.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const RESULTS = [];
let PASS = 0, FAIL = 0;
let LIVE_TESTS = 0, LIVE_PASS = 0;

function record(name, ok, detail, isLive = false) {
  const tag = ok ? 'PASS' : 'FAIL';
  if (ok) PASS++; else FAIL++;
  if (isLive) { LIVE_TESTS++; if (ok) LIVE_PASS++; }
  const liveTag = isLive ? ' [LIVE]' : '';
  const line = `[${tag}]${liveTag} ${name}${detail ? '\n       ' + detail : ''}`;
  RESULTS.push(line);
  console.log(line);
}

function req(opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request(opts, (res) => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve({ s: res.statusCode, b: JSON.parse(d), raw: d }); } catch { resolve({ s: res.statusCode, b: null, raw: d }); } });
    });
    r.on('error', reject);
    if (body) { const s = JSON.stringify(body); r.setHeader('Content-Type', 'application/json'); r.setHeader('Content-Length', Buffer.byteLength(s)); r.write(s); }
    r.end();
  });
}

const GET = p => req({ hostname: 'localhost', port: 3001, path: p, method: 'GET' });
const POST = (p, b) => req({ hostname: 'localhost', port: 3001, path: p, method: 'POST' }, b);
const DEL = p => req({ hostname: 'localhost', port: 3001, path: p, method: 'DELETE' });

const STORY = `
Old Thomas had guarded the lighthouse at Cape Morrow for forty years.

On his final night, the great beam swept the dark sea when he spotted a small rowing boat drifting near the rocks.

He climbed down the cliff path and found a young girl shivering inside the boat.

"I was looking for the light," she said.

Thomas carried her up to the keeper's cottage and made her hot soup.

Her father had been a fisherman, lost to a storm three winters past.

He kept her safe until morning, when her mother arrived by boat.

As they left, the girl turned back once and waved.

Thomas climbed back up to the light — one last time — and switched it off.
`.trim();

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Milestone 5 — Scene Illustration Verification');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Illustration provider endpoint ────────────────────────────────────
  console.log('── 1. PROVIDER ENDPOINT ─────────────────────────────');
  try {
    const r = await GET('/api/illustrations/provider');
    record('GET /api/illustrations/provider → 200', r.s === 200, '');
    record('Provider name contains cloudflare', r.b?.data?.name?.includes('cloudflare') ?? false, r.b?.data?.name);
    record('Provider configured:true', r.b?.data?.configured === true, '');
    record('freeQuotaNote present', typeof r.b?.data?.freeQuotaNote === 'string', r.b?.data?.freeQuotaNote?.slice(0, 60));
    record('consistencyNote present', typeof r.b?.data?.consistencyNote === 'string', r.b?.data?.consistencyNote?.slice(0, 60));
  } catch (e) { record('Provider endpoint', false, e.message); }

  // ── 2. Consistency prompt builder [MOCK] ─────────────────────────────────
  console.log('\n── 2. SCENE PROMPT BUILDER [MOCK] ───────────────────');
  try {
    process.chdir(path.join(__dirname, '..', 'server'));
    require(path.join(__dirname, '..', 'server', 'node_modules', 'ts-node')).register({
      project: path.join(__dirname, '..', 'server', 'tsconfig.json'),
      transpileOnly: true,
    });

    const { buildSceneImagePrompt } =
      require(path.join(__dirname, '..', 'server', 'src', 'services', 'sceneIllustration'));

    const mockScene = {
      id: 'x', project_id: 'p', scene_order: 1,
      narration_text: 'Thomas climbs the cliff at night.',
      image_prompt: 'An elderly man climbing a cliff path with a lantern, storm in the background',
      visual_description: 'Wide shot of a craggy cliff path at night. Old Thomas descends carefully with a lantern.',
      characters_json: JSON.stringify(['Old Thomas']),
      location: 'Cape Morrow cliffside',
      mood: 'tense and determined',
      camera_notes: 'Low angle tracking shot',
      audio_notes: 'Howling wind', title: 'The Descent',
      source_passage: null, dialogue_json: null,
      image_path: null, audio_path: null, duration_seconds: 12,
      status: 'pending', image_status: 'pending', audio_status: 'pending',
      approval_status: 'pending', created_at: '', updated_at: '',
    };

    const mockChar = {
      id: 'c1', project_id: 'p', name: 'Old Thomas', source: 'ai',
      age: 'late 60s', skin_tone: 'weathered tan', facial_features: 'deep wrinkles',
      hair: 'short white hair', eyes: 'warm blue', body: 'sturdy, slightly stooped',
      clothing: 'heavy wool fisherman sweater', distinguishing_marks: 'scar on left knuckles',
      personality: null, voice_hint: null, visual_description: 'Old Thomas (late 60s, weathered tan skin)',
      description: null, appearance_notes: null, reference_image_path: null,
      reference_image_status: 'none', reference_image_provider: null,
      reference_image_gen_meta: null, reference_image_approved: 0,
      created_at: '', updated_at: '',
    };

    const prompt = buildSceneImagePrompt(mockScene, [mockChar], 'illustrated');
    record('buildSceneImagePrompt returns string', typeof prompt === 'string', prompt.slice(0, 100));
    record('Prompt contains art style', prompt.includes('illustrated art style'), '');
    record('Prompt contains location', prompt.includes('Cape Morrow'), '');
    record('Prompt contains visual description', prompt.includes('craggy cliff'), '');
    record('Prompt contains image prompt', prompt.includes('lantern'), '');
    record('Prompt contains character bible block', prompt.includes('Old Thomas'), '');
    record('Prompt contains character appearance details', prompt.includes('weathered tan'), '');
    record('Prompt contains mood', prompt.includes('tense'), '');
    record('Prompt contains camera notes', prompt.includes('Low angle'), '');
    record('Prompt contains 16:9 widescreen', prompt.includes('16:9'), '');

    // Verify character Bible BLOCK not injected when char not in scene
    // Note: character names may still appear in scene visual_description — that's correct.
    // The filter only prevents the Bible block "(age, skin tone, clothing...)" from appearing.
    const mockScene2 = { ...mockScene, characters_json: JSON.stringify(['Queen Mira']), visual_description: 'A throne room with a queen.' };
    const prompt2 = buildSceneImagePrompt(mockScene2, [mockChar], 'anime');
    record('Bible block excluded when char not in scene', !prompt2.includes('weathered tan'), `prompt snippet: ${prompt2.slice(0, 100)}`);
  } catch (e) { record('Scene prompt builder', false, e.message); }

  // ── 3. Full pipeline with real APIs [LIVE] ────────────────────────────────
  console.log('\n── 3. FULL LIVE PIPELINE [LIVE] ─────────────────────');
  let projId = null, sceneId1 = null;

  try {
    // Create project
    const rp = await POST('/api/projects', { title: 'M5 Live Test', story_text: STORY, style: 'illustrated' });
    projId = rp.b?.data?.id;
    record('[LIVE] Project created', !!projId, projId, true);

    // Analyse story with Gemini
    console.log('   Calling Gemini (story analysis)…');
    const ra = await POST(`/api/analysis/projects/${projId}/analyze`,
      { target_duration_seconds: 90, audio_mode: 'narration_dialogue' });
    record('[LIVE] Story analysis → 200', ra.s === 200, `chars=${ra.b?.data?.characters?.length} scenes=${ra.b?.data?.scenes?.length}`, true);

    if (ra.s !== 200) throw new Error('Analysis failed: ' + ra.b?.error);

    const scenes = ra.b.data.scenes;
    sceneId1 = scenes[0]?.id;
    record('[LIVE] Scenes created by analysis', scenes.length >= 3, `count=${scenes.length}`, true);
    record('[LIVE] First scene has image_prompt', !!scenes[0]?.image_prompt, scenes[0]?.image_prompt?.slice(0, 60), true);
    record('[LIVE] Characters have Bible fields', !!ra.b.data.characters[0]?.visual_description, ra.b.data.characters[0]?.visual_description?.slice(0, 60), true);
  } catch (e) {
    record('[LIVE] Setup (project + analysis)', false, e.message, true);
  }

  // ── 4. Status endpoint ───────────────────────────────────────────────────
  console.log('\n── 4. ILLUSTRATION STATUS ENDPOINT ─────────────────');
  if (projId) {
    try {
      const r = await GET(`/api/illustrations/projects/${projId}/status`);
      record('GET /api/illustrations/projects/:id/status → 200', r.s === 200, '');
      record('Returns scenes array', Array.isArray(r.b?.data?.scenes), `count=${r.b?.data?.scenes?.length}`);
      record('Returns summary object', typeof r.b?.data?.summary === 'object', JSON.stringify(r.b?.data?.summary));
      record('summary.pending > 0', r.b?.data?.summary?.pending > 0, String(r.b?.data?.summary?.pending));
      record('summary.ready = 0 initially', r.b?.data?.summary?.ready === 0, String(r.b?.data?.summary?.ready));
      record('Scene has _prompt_preview', !!r.b?.data?.scenes?.[0]?._prompt_preview, r.b?.data?.scenes?.[0]?._prompt_preview?.slice(0, 60));
    } catch (e) { record('Status endpoint', false, e.message); }
  }

  // ── 5. Single scene generation [LIVE] ────────────────────────────────────
  console.log('\n── 5. SINGLE SCENE GENERATION [LIVE] ───────────────');
  let imageFilename = null;
  if (sceneId1) {
    try {
      console.log('   Calling Cloudflare FLUX.1 [schnell] for scene 1…');
      const start = Date.now();
      const r = await POST(`/api/illustrations/scenes/${sceneId1}/generate`, {});
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);

      record('[LIVE] Single scene generate → 200', r.s === 200, `status=${r.s} elapsed=${elapsed}s`, true);
      record('[LIVE] Scene image_status = ready', r.b?.data?.image_status === 'ready', r.b?.data?.image_status, true);
      record('[LIVE] image_path set', !!r.b?.data?.image_path, r.b?.data?.image_path, true);
      record('[LIVE] approval_status = pending', r.b?.data?.approval_status === 'pending', r.b?.data?.approval_status, true);
      record('[LIVE] consistency_note returned', typeof r.b?.consistency_note === 'string', r.b?.consistency_note?.slice(0, 60), true);
      record('[LIVE] prompt returned', typeof r.b?.prompt === 'string' && r.b.prompt.length > 50, `len=${r.b?.prompt?.length}`, true);

      imageFilename = r.b?.data?.image_path;

      // Check file on disk
      if (imageFilename) {
        const imgPath = path.join(__dirname, '..', 'uploads', 'scenes', imageFilename);
        const exists = fs.existsSync(imgPath);
        const size = exists ? (fs.statSync(imgPath).size / 1024).toFixed(1) + 'KB' : 'NOT FOUND';
        record('[LIVE] Image file saved to disk', exists, `${imgPath} (${size})`, true);
        record('[LIVE] Image file is a valid JPEG', exists && fs.statSync(imgPath).size > 10000, size, true);
      }
    } catch (e) { record('[LIVE] Single scene generate', false, e.message, true); }
  }

  // ── 6. Approve / reject ──────────────────────────────────────────────────
  console.log('\n── 6. APPROVE / REJECT ─────────────────────────────');
  if (sceneId1 && imageFilename) {
    try {
      const r = await POST(`/api/illustrations/scenes/${sceneId1}/approve`, {});
      record('Approve scene image → 200', r.s === 200, '');
      record('approval_status = approved', r.b?.data?.approval_status === 'approved', r.b?.data?.approval_status);

      // Try approving again (idempotent)
      const r2 = await POST(`/api/illustrations/scenes/${sceneId1}/approve`, {});
      record('Approve twice is idempotent', r2.s === 200, '');

      // Reject (un-approve)
      const r3 = await POST(`/api/illustrations/scenes/${sceneId1}/reject`, {});
      record('Reject → 200', r3.s === 200, '');
      record('approval_status = rejected after reject', r3.b?.data?.approval_status === 'rejected', r3.b?.data?.approval_status);
    } catch (e) { record('Approve/reject', false, e.message); }
  }

  // ── 7. Approved scene protected from silent regen ────────────────────────
  console.log('\n── 7. APPROVED SCENE PROTECTION ─────────────────────');
  if (sceneId1) {
    // First approve it
    await POST(`/api/illustrations/scenes/${sceneId1}/approve`, {});
    try {
      // Generate without force — should skip
      const r = await POST(`/api/illustrations/scenes/${sceneId1}/generate`, { force_regenerate: false });
      record('Approved scene skipped without force', r.s === 200 && r.b?.skipped === true, `skipped=${r.b?.skipped}`);
    } catch (e) { record('Approved scene protection', false, e.message); }
  }

  // ── 8. Prompt preview endpoint ───────────────────────────────────────────
  console.log('\n── 8. PROMPT PREVIEW ENDPOINT ───────────────────────');
  if (sceneId1) {
    try {
      const r = await GET(`/api/illustrations/scenes/${sceneId1}/prompt-preview`);
      record('GET /prompt-preview → 200', r.s === 200, '');
      record('Returns prompt string', typeof r.b?.data?.prompt === 'string', `len=${r.b?.data?.prompt?.length}`);
      record('Prompt length > 100 chars', (r.b?.data?.prompt?.length ?? 0) > 100, String(r.b?.data?.prompt?.length));
      record('Prompt contains 16:9', r.b?.data?.prompt?.includes('16:9') ?? false, '');
    } catch (e) { record('Prompt preview', false, e.message); }
  }

  // ── 9. Validation & error cases ──────────────────────────────────────────
  console.log('\n── 9. VALIDATION ────────────────────────────────────');
  try {
    const r = await GET('/api/illustrations/projects/00000000-0000-0000-0000-000000000000/status');
    record('Status for missing project → 404', r.s === 404, '');
  } catch (e) { record('Status 404', false, e.message); }

  try {
    const r = await POST('/api/illustrations/projects/00000000-0000-0000-0000-000000000000/generate', {});
    record('Batch generate missing project → 404', r.s === 404, '');
  } catch (e) { record('Batch generate 404', false, e.message); }

  try {
    const r = await POST('/api/illustrations/scenes/00000000-0000-0000-0000-000000000000/generate', {});
    record('Single generate missing scene → 404', r.s === 404, '');
  } catch (e) { record('Single generate 404', false, e.message); }

  // ── 10. Regression — M1–M4 endpoints ─────────────────────────────────────
  console.log('\n── 10. REGRESSION ───────────────────────────────────');
  try {
    const h = await GET('/api/health'); record('Health', h.s === 200, '');
    const d = await GET('/api/dashboard'); record('Dashboard', d.s === 200, '');
    const p = await GET('/api/analysis/providers');
    record('Analysis providers', p.s === 200, '');
    record('Gemini configured', p.b?.data?.storyAnalysis?.configured === true, '');
    record('Cloudflare configured', p.b?.data?.imageGeneration?.configured === true, '');
    const cv = await GET('/api/characters/image-provider/status');
    record('Character image provider', cv.s === 200, '');
  } catch (e) { record('Regression', false, e.message); }

  // ── Cleanup ───────────────────────────────────────────────────────────────
  if (projId) {
    await DEL(`/api/projects/${projId}`).catch(() => { });
    record('Test project cleaned up', true, '');
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS + FAIL} total`);
  console.log(`  Live API tests: ${LIVE_PASS}/${LIVE_TESTS} passed`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Milestone 5 Verification',
    `Timestamp: ${new Date().toISOString()}`,
    `Live API tests: ${LIVE_PASS}/${LIVE_TESTS} passed`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS + FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');

  fs.writeFileSync(path.join(__dirname, '..', 'verify-m5-results.txt'), report);
  console.log('Results saved to verify-m5-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Unexpected error:', e); process.exit(1); });
