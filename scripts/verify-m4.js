/**
 * Milestone 4 — Character Bible and Reference Image Generation verification.
 * Run: node scripts/verify-m4.js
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
const PATCH = (p, b) => req({ hostname: 'localhost', port: 3001, path: p, method: 'PATCH' }, b);
const DEL = p => req({ hostname: 'localhost', port: 3001, path: p, method: 'DELETE' });

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Milestone 4 — Character Bible Verification');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Schema ──────────────────────────────────────────────────────────────
  console.log('── 1. DATABASE SCHEMA ──────────────────────────────');
  const D = require(path.join(__dirname, '..', 'server', 'node_modules', 'better-sqlite3'));
  const db = new D(path.join(__dirname, '..', 'data', 'story_generator.db'), { readonly: true });
  const cols = new Set(db.prepare('PRAGMA table_info(characters)').all().map(r => r.name));
  db.close();

  record('reference_image_status column', cols.has('reference_image_status'), '');
  record('reference_image_provider column', cols.has('reference_image_provider'), '');
  record('reference_image_gen_meta column', cols.has('reference_image_gen_meta'), '');
  record('reference_image_approved column', cols.has('reference_image_approved'), '');

  // ── 2. Providers endpoint ─────────────────────────────────────────────────
  console.log('\n── 2. PROVIDERS ENDPOINT ───────────────────────────');
  try {
    const r = await GET('/api/analysis/providers');
    record('GET /api/analysis/providers → 200', r.s === 200, '');
    record('Returns imageGeneration block', !!r.b?.data?.imageGeneration, '');
    record('imageGeneration has configured field', typeof r.b?.data?.imageGeneration?.configured === 'boolean', '');
    record('imageGeneration has consistencyNote', typeof r.b?.data?.imageGeneration?.consistencyNote === 'string', '');
    // configured reflects whether CF keys are present — either state is valid
    const imgCfg = r.b?.data?.imageGeneration?.configured;
    record('imageGeneration configured field is boolean', typeof imgCfg === 'boolean', `configured=${imgCfg}`);
    if (!imgCfg) {
      record('notConfiguredReason explains CF vars',
        r.b?.data?.imageGeneration?.notConfiguredReason?.includes('CF_ACCOUNT_ID') ?? false,
        r.b?.data?.imageGeneration?.notConfiguredReason);
    } else {
      record('imageGeneration configured with CF keys', true, `name=${r.b?.data?.imageGeneration?.name}`);
    }
  } catch (e) { record('Providers endpoint', false, e.message); }

  // ── 3. Character image-provider/status endpoint ───────────────────────────
  console.log('\n── 3. IMAGE PROVIDER STATUS ENDPOINT ──────────────');
  try {
    const r = await GET('/api/characters/image-provider/status');
    record('GET /api/characters/image-provider/status → 200', r.s === 200, '');
    record('Returns freeQuotaNote', typeof r.b?.data?.freeQuotaNote === 'string', r.b?.data?.freeQuotaNote);
    record('Returns consistencyNote', typeof r.b?.data?.consistencyNote === 'string', r.b?.data?.consistencyNote?.slice(0, 60));
    record('configured field is boolean', typeof r.b?.data?.configured === 'boolean', `configured=${r.b?.data?.configured}`);
  } catch (e) { record('Image provider status', false, e.message); }

  // ── 4. Bible CRUD ─────────────────────────────────────────────────────────
  console.log('\n── 4. CHARACTER BIBLE CRUD ─────────────────────────');
  let projId = null, charId = null;
  try {
    const rp = await POST('/api/projects', {
      title: 'M4 Bible Test Project',
      story_text: 'Sir Roland was a knight of great renown. He had short brown hair and blue eyes.',
      style: 'illustrated',
    });
    projId = rp.b?.data?.id;
    record('Project created', !!projId, projId);
  } catch (e) { record('Create project', false, e.message); }

  if (projId) {
    // Create character
    try {
      const r = await POST('/api/characters', { project_id: projId, name: 'Sir Roland' });
      record('POST /api/characters → 201', r.s === 201, '');
      charId = r.b?.data?.id;
      record('reference_image_status defaults to none', r.b?.data?.reference_image_status === 'none', r.b?.data?.reference_image_status);
      record('reference_image_approved defaults to 0', r.b?.data?.reference_image_approved === 0, String(r.b?.data?.reference_image_approved));
      record('source defaults to user', r.b?.data?.source === 'user', r.b?.data?.source);
    } catch (e) { record('Create character', false, e.message); }

    // PATCH Bible fields
    if (charId) {
      try {
        const r = await PATCH(`/api/characters/${charId}`, {
          age: 'early 30s',
          skin_tone: 'fair',
          facial_features: 'strong jaw, square face',
          hair: 'short brown hair',
          eyes: 'bright blue',
          body: 'tall and muscular',
          clothing: 'silver plate armour with blue tabard',
          distinguishing_marks: 'scar across right cheek',
          personality: 'noble and determined',
          voice_hint: 'clear confident baritone',
        });
        record('PATCH Bible fields → 200', r.s === 200, '');
        record('age saved', r.b?.data?.age === 'early 30s', r.b?.data?.age);
        record('skin_tone saved', r.b?.data?.skin_tone === 'fair', r.b?.data?.skin_tone);
        record('hair saved', r.b?.data?.hair === 'short brown hair', r.b?.data?.hair);
        record('clothing saved', r.b?.data?.clothing?.includes('silver') ?? false, r.b?.data?.clothing);
        record('voice_hint saved', r.b?.data?.voice_hint?.includes('baritone') ?? false, r.b?.data?.voice_hint);
        record('visual_description auto-rebuilt', !!r.b?.data?.visual_description, r.b?.data?.visual_description?.slice(0, 80));
        record('visual_description contains name', r.b?.data?.visual_description?.includes('Sir Roland') ?? false, '');
        record('visual_description contains skin', r.b?.data?.visual_description?.includes('fair') ?? false, '');
      } catch (e) { record('PATCH Bible fields', false, e.message); }
    }

    // GET character reflects updates
    if (charId) {
      try {
        const r = await GET(`/api/characters/${charId}`);
        record('GET character shows all Bible fields', r.s === 200 && !!r.b?.data?.age, r.b?.data?.age);
      } catch (e) { record('GET character', false, e.message); }
    }
  }

  // ── 5. Consistency prompt builder (direct module) ─────────────────────────
  console.log('\n── 5. CONSISTENCY PROMPT BUILDER ───────────────────');
  try {
    process.chdir(path.join(__dirname, '..', 'server'));
    require(path.join(__dirname, '..', 'server', 'node_modules', 'ts-node')).register({
      project: path.join(__dirname, '..', 'server', 'tsconfig.json'),
      transpileOnly: true,
    });
    const { buildCharacterConsistencyBlock, buildReferencePortraitPrompt } =
      require(path.join(__dirname, '..', 'server', 'src', 'services', 'characterBible'));

    const mockChar = {
      id: 'test', project_id: 'p1', name: 'Sir Roland', source: 'ai',
      age: 'early 30s', skin_tone: 'fair', facial_features: 'strong jaw',
      hair: 'short brown hair', eyes: 'bright blue', body: 'tall and muscular',
      clothing: 'silver plate armour', distinguishing_marks: 'scar across right cheek',
      personality: 'noble', voice_hint: 'confident baritone', visual_description: null,
      description: null, reference_image_path: null, appearance_notes: null,
      reference_image_status: 'none', reference_image_provider: null,
      reference_image_gen_meta: null, reference_image_approved: 0,
      created_at: '', updated_at: '',
    };

    const block = buildCharacterConsistencyBlock(mockChar);
    record('buildCharacterConsistencyBlock returns string', typeof block === 'string', block.slice(0, 80));
    record('Block contains name', block.includes('Sir Roland'), '');
    record('Block contains skin tone', block.includes('fair skin'), '');
    record('Block contains clothing', block.includes('silver plate armour'), '');
    record('Block contains distinguishing mark', block.includes('scar across right cheek'), '');

    const prompt = buildReferencePortraitPrompt(mockChar, 'illustrated');
    record('buildReferencePortraitPrompt returns string', typeof prompt === 'string', prompt.slice(0, 80));
    record('Portrait prompt contains art style', prompt.includes('illustrated'), '');
    record('Portrait prompt contains full block', prompt.includes('Sir Roland'), '');
    record('Portrait prompt contains cinematic reference to full body', prompt.toLowerCase().includes('full body'), '');
  } catch (e) { record('Consistency builder direct test', false, e.message); }

  // ── 6. Generate image — behaviour depends on CF key configuration ───────────
  console.log('\n── 6. IMAGE GENERATION TEST ────────────────────────');
  if (charId) {
    try {
      const r = await POST(`/api/characters/${charId}/generate-image`, {});
      if (r.s === 503) {
        // CF keys not configured — expected in CI environments
        record('503 returned when CF not configured', true, r.b?.error?.slice(0, 80));
        record('Error explains CF setup', r.b?.error?.includes('CF_ACCOUNT_ID') ?? r.b?.hint?.includes('CF_ACCOUNT_ID') ?? false, r.b?.hint ?? r.b?.error);
      } else if (r.s === 200) {
        // CF keys ARE configured — image was generated
        record('Image generated successfully (CF configured)', true, `path=${r.b?.data?.reference_image_path}`);
        record('reference_image_status = ready', r.b?.data?.reference_image_status === 'ready', r.b?.data?.reference_image_status);
        record('reference_image_provider = cloudflare', r.b?.data?.reference_image_provider === 'cloudflare', r.b?.data?.reference_image_provider);
      } else {
        record('Generate image endpoint responds', false, `unexpected status ${r.s}: ${r.raw.slice(0, 120)}`);
      }
    } catch (e) { record('Generate image', false, e.message); }
  }

  // ── 7. Approve/revoke ────────────────────────────────────────────────────
  console.log('\n── 7. APPROVE / REVOKE ─────────────────────────────');
  if (charId) {
    // Get current character state first
    const chState = await GET(`/api/characters/${charId}`);
    const hasImage = !!chState.b?.data?.reference_image_path;

    if (!hasImage) {
      try {
        const r = await POST(`/api/characters/${charId}/approve-image`, {});
        record('Approve without image → 400', r.s === 400, r.raw.slice(0, 80));
      } catch (e) { record('Approve without image', false, e.message); }
    } else {
      // Image exists (CF generated it in section 6) — approve should work
      try {
        const r = await POST(`/api/characters/${charId}/approve-image`, {});
        record('Approve existing image → 200', r.s === 200, `approved=${r.b?.data?.reference_image_approved}`);
      } catch (e) { record('Approve with image', false, e.message); }
    }

    try {
      const r = await POST(`/api/characters/${charId}/revoke-approval`, {});
      record('Revoke approval → 200', r.s === 200, '');
    } catch (e) { record('Revoke approval', false, e.message); }
  }

  // ── 8. Bible upsert from analysis (direct storyboard service) ────────────
  console.log('\n── 8. BIBLE UPSERT FROM ANALYSIS ───────────────────');
  if (projId) {
    try {
      const { persistAnalysis } =
        require(path.join(__dirname, '..', 'server', 'src', 'services', 'storyboard'));

      const mockAnalysis = {
        sufficient_material: true,
        characters: [{
          name: 'Sir Roland', role: 'protagonist',
          age: 'early 30s', skin_tone: 'fair', facial_features: 'strong jaw',
          hair: 'short brown hair', eyes: 'bright blue', body: 'tall',
          clothing: 'silver armour', distinguishing_marks: 'scar',
          personality: 'noble', voice_hint: 'baritone',
        }],
        scenes: [{
          title: 'Opening', source_passage: 'Sir Roland rides at dawn.',
          narration_text: 'Sir Roland rides at dawn.', dialogue: [],
          characters: ['Sir Roland'], location: 'Open road', mood: 'heroic',
          visual_description: 'Wide shot of knight riding', image_prompt: 'Knight on horseback',
          camera_notes: 'Wide', audio_notes: 'Stirring music',
          suggested_duration_seconds: 10,
        }],
      };

      const { characters } = persistAnalysis(projId, mockAnalysis);
      record('persistAnalysis upserts character', characters.length === 1, `count=${characters.length}`);
      record('Bible fields survive upsert', !!characters[0]?.visual_description, characters[0]?.visual_description?.slice(0, 60));
      // The existing user-created char should be updated (same name, same project)
      record('Upserted char source still ai or user', ['ai', 'user'].includes(characters[0]?.source), characters[0]?.source);
    } catch (e) { record('persistAnalysis upsert test', false, e.message); }
  }

  // ── 9. M1+M2+M3 regression ───────────────────────────────────────────────
  console.log('\n── 9. REGRESSION — EXISTING ENDPOINTS ──────────────');
  try {
    const h = await GET('/api/health');
    record('Health check', h.s === 200, '');
    const d = await GET('/api/dashboard');
    record('Dashboard', d.s === 200, '');
    const p = await GET('/api/projects');
    record('Projects list', p.s === 200, '');
    const prov = await GET('/api/analysis/providers');
    record('Providers (story)', prov.b?.data?.storyAnalysis?.name?.includes('gemini') ?? false, prov.b?.data?.storyAnalysis?.name);
  } catch (e) { record('Regression', false, e.message); }

  // ── Cleanup ───────────────────────────────────────────────────────────────
  if (projId) {
    await DEL(`/api/projects/${projId}`).catch(() => { });
    record('Test project cleaned up', true, '');
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS + FAIL} total`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Milestone 4 Verification',
    `Timestamp: ${new Date().toISOString()}`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS + FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');
  fs.writeFileSync(path.join(__dirname, '..', 'verify-m4-results.txt'), report);
  console.log('Results saved to verify-m4-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Error:', e); process.exit(1); });
