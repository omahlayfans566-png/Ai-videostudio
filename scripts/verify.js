/**
 * Post-maintenance verification script.
 * Tests all API endpoints, database, proxy, and persistence.
 * Run: node scripts/verify.js
 */
'use strict';

const http = require('http');
const fs   = require('fs');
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

const GET  = p     => req({ hostname:'localhost', port:3001, path:p, method:'GET'    });
const POST = (p,b) => req({ hostname:'localhost', port:3001, path:p, method:'POST'   }, b);
const DEL  = p     => req({ hostname:'localhost', port:3001, path:p, method:'DELETE' });
const PROXY= p     => req({ hostname:'localhost', port:5173, path:p, method:'GET'    });

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Post-Maintenance Verification');
  console.log('══════════════════════════════════════════════════\n');

  // 1. Backend health
  try {
    const r = await GET('/api/health');
    record('Backend health → 200', r.s === 200, r.raw);
    record('Response envelope success:true', r.b?.success === true, '');
  } catch (e) { record('Backend health', false, e.message); }

  // 2. Dashboard
  try {
    const r = await GET('/api/dashboard');
    record('Dashboard → 200', r.s === 200, '');
    record('Dashboard stats shape valid',
      typeof r.b?.data?.total_projects === 'number' &&
      Array.isArray(r.b?.data?.recent_projects), JSON.stringify(r.b?.data));
  } catch (e) { record('Dashboard', false, e.message); }

  // 3. Existing "My First Story" project is still there
  try {
    const r = await GET('/api/projects');
    const projects = r.b?.data ?? [];
    const firstStory = projects.find(p => p.title === 'My First Story');
    record('Real project "My First Story" preserved', !!firstStory,
      `total projects: ${projects.length}`);
    record('No leftover test projects', !projects.find(p => p.title.includes('Verification') || p.title.includes('Persistence')),
      projects.map(p => p.title).join(', '));
  } catch (e) { record('Projects list', false, e.message); }

  // 4. Full project CRUD
  let pid = null;
  try {
    const r = await POST('/api/projects', { title:'Maintenance Test', style:'illustrated' });
    record('POST /api/projects → 201', r.s === 201, '');
    pid = r.b?.data?.id;
    record('Project UUID assigned', /^[0-9a-f-]{36}$/.test(pid ?? ''), pid);
  } catch (e) { record('POST /api/projects', false, e.message); }

  if (pid) {
    try {
      const r = await GET(`/api/projects/${pid}`);
      record('GET /api/projects/:id → 200', r.s === 200, '');
    } catch (e) { record('GET /api/projects/:id', false, e.message); }

    try {
      const r = await DEL(`/api/projects/${pid}`);
      record('DELETE /api/projects/:id → 200', r.s === 200, '');
      const r2 = await GET(`/api/projects/${pid}`);
      record('Deleted project → 404', r2.s === 404, `status=${r2.s}`);
    } catch (e) { record('DELETE /api/projects/:id', false, e.message); }
  }

  // 5. Character with appearance_notes
  let projId = null, charId = null;
  try {
    const rp = await POST('/api/projects', { title:'Char Test Project', style:'illustrated' });
    projId = rp.b?.data?.id;
    const rc = await POST('/api/characters', {
      project_id: projId,
      name: 'Hero',
      appearance_notes: 'Tall, red cloak, gold eyes',
    });
    record('POST /api/characters → 201', rc.s === 201, '');
    record('appearance_notes stored', rc.b?.data?.appearance_notes === 'Tall, red cloak, gold eyes', rc.b?.data?.appearance_notes);
    charId = rc.b?.data?.id;
  } catch (e) { record('Characters', false, e.message); }

  // Cleanup
  if (projId) { await DEL(`/api/projects/${projId}`).catch(() => {}); }

  // 6. Scene CRUD
  let proj2Id = null;
  try {
    const rp = await POST('/api/projects', { title:'Scene Test Project', style:'illustrated' });
    proj2Id = rp.b?.data?.id;
    const rs = await POST('/api/scenes', {
      project_id: proj2Id, scene_order: 1,
      narration_text: 'The story begins.',
      image_prompt: 'A glowing door in a dark forest',
    });
    record('POST /api/scenes → 201', rs.s === 201, '');
    record('Scene status = pending', rs.b?.data?.status === 'pending', rs.b?.data?.status);
  } catch (e) { record('Scenes', false, e.message); }
  if (proj2Id) { await DEL(`/api/projects/${proj2Id}`).catch(() => {}); }

  // 7. Input validation
  try {
    const r = await POST('/api/projects', {});
    record('Missing title → 400', r.s === 400, r.raw);
  } catch (e) { record('Input validation', false, e.message); }

  // 8. 404 handling
  try {
    const r = await GET('/api/projects/00000000-0000-0000-0000-000000000000');
    record('Non-existent resource → 404', r.s === 404, '');
    const r2 = await GET('/api/does-not-exist');
    record('Unknown route → 404', r2.s === 404, r2.raw);
  } catch (e) { record('404 handling', false, e.message); }

  // 9. Vite proxy
  try {
    const r = await PROXY('/api/health');
    record('Vite proxy /api → Express (port 5173→3001)', r.s === 200, `status=${r.s}`);
  } catch (e) { record('Vite proxy', false, `Cannot reach port 5173: ${e.message}`); }

  // 10. Database direct
  try {
    const Database = require(path.join(__dirname, '..', 'server', 'node_modules', 'better-sqlite3'));
    const db = new Database(path.join(__dirname, '..', 'data', 'story_generator.db'), { readonly: true });
    const tables   = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'  ORDER BY name`).all().map(t=>t.name);
    const triggers = db.prepare(`SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name`).all().map(t=>t.name);
    const wal      = db.prepare('PRAGMA journal_mode').get().journal_mode;
    db.close();
    record('All 4 tables present', ['characters','projects','scenes','video_jobs'].every(t => tables.includes(t)), tables.join(','));
    record('All 4 updated_at triggers present', triggers.length >= 4, triggers.join(','));
    record('WAL mode active', wal === 'wal', `mode=${wal}`);
  } catch (e) { record('Database direct check', false, e.message); }

  // 11. Rollup patch present
  try {
    const nativeJs = fs.readFileSync(
      path.join(__dirname, '..', 'client', 'node_modules', 'rollup', 'dist', 'native.js'), 'utf8');
    record('rollup/dist/native.js has canonical WDAC patch', nativeJs.includes('WDAC-PATCH:wasm-node'), '');
    const wasmNative = require(path.join(__dirname, '..', 'client', 'node_modules', '@rollup', 'wasm-node', 'dist', 'native.js'));
    record('@rollup/wasm-node parse is a function', typeof wasmNative.parse === 'function', '');
  } catch (e) { record('Rollup patch check', false, e.message); }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  ${PASS} PASS  |  ${FAIL} FAIL  |  ${PASS+FAIL} total`);
  console.log('══════════════════════════════════════════════════\n');

  const report = [
    'AI Story Video Generator — Post-Maintenance Verification',
    `Timestamp: ${new Date().toISOString()}`,
    '═'.repeat(52),
    ...RESULTS,
    '═'.repeat(52),
    `TOTAL: ${PASS+FAIL} | PASS: ${PASS} | FAIL: ${FAIL}`,
  ].join('\n');
  fs.writeFileSync(path.join(__dirname, '..', 'verify-maintenance-results.txt'), report);
  console.log('Results saved to verify-maintenance-results.txt');
  process.exit(FAIL > 0 ? 1 : 0);
}

run().catch(e => { console.error('Unexpected error:', e); process.exit(1); });
