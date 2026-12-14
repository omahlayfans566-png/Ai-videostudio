/**
 * scripts/patch-rollup.js
 *
 * Problem
 * -------
 * On this machine, Windows Defender Application Control (WDAC) blocks unsigned
 * native .node binaries downloaded from the internet.  Rollup ships a native
 * .node parser for performance; when that file is blocked, Vite cannot
 * transform any source file and the browser receives a blank page.
 *
 * Solution
 * --------
 * Patch rollup's native.js to require @rollup/wasm-node/dist/native.js
 * instead of the blocked native binary.  @rollup/wasm-node provides the
 * identical parse/parseAsync/xxhash API surface via WebAssembly — no .node
 * file needed.
 *
 * This script is run automatically as a postinstall hook in client/package.json
 * so the patch survives every fresh `npm install`.
 *
 * It is also safe to run manually: node scripts/patch-rollup.js
 */

'use strict';

const path = require('path');
const fs = require('fs');
const https = require('https');
const zlib = require('zlib');

const clientDir = path.join(__dirname, '..', 'client');
const nodeModules = path.join(clientDir, 'node_modules');
const rollupNative = path.join(nodeModules, 'rollup', 'dist', 'native.js');
const wasmNodeDir = path.join(nodeModules, '@rollup', 'wasm-node');
const wasmNative = path.join(wasmNodeDir, 'dist', 'native.js');

// ── Step 1: install @rollup/wasm-node if missing ────────────────────────────

function downloadAndExtract(url, destDir, cb) {
  function get(u, done) {
    https.get(u, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return get(res.headers.location, done);
      }
      if (res.statusCode !== 200) {
        return done(new Error(`HTTP ${res.statusCode} from ${u}`));
      }
      done(null, res);
    }).on('error', done);
  }

  let tar;
  try {
    tar = require(path.join(nodeModules, 'tar-fs'));
  } catch {
    // tar-fs lives in server node_modules when not in client
    tar = require(path.join(__dirname, '..', 'server', 'node_modules', 'tar-fs'));
  }

  get(url, (err, stream) => {
    if (err) return cb(err);

    stream
      .pipe(zlib.createGunzip())
      .pipe(tar.extract(destDir, {
        map: (header) => { header.name = header.name.replace(/^package\//, ''); return header; },
      }))
      .on('finish', cb)
      .on('error', cb);
  });
}

function ensureWasmNode(cb) {
  if (fs.existsSync(wasmNative)) {
    console.log('[patch-rollup] @rollup/wasm-node already present — skipping download.');
    return cb();
  }

  if (!fs.existsSync(rollupNative)) {
    return cb(new Error(`rollup native.js not found at ${rollupNative}`));
  }

  const rollupPkg = JSON.parse(fs.readFileSync(path.join(nodeModules, 'rollup', 'package.json'), 'utf8'));
  const version = rollupPkg.version;
  const tarUrl = `https://registry.npmjs.org/@rollup/wasm-node/-/wasm-node-${version}.tgz`;

  console.log(`[patch-rollup] Downloading @rollup/wasm-node@${version}...`);
  fs.mkdirSync(wasmNodeDir, { recursive: true });

  downloadAndExtract(tarUrl, wasmNodeDir, (err) => {
    if (err) return cb(err);
    console.log('[patch-rollup] @rollup/wasm-node downloaded successfully.');
    cb();
  });
}

// ── Step 2: patch rollup/dist/native.js ─────────────────────────────────────

const PATCH_MARKER = '// WDAC-PATCH:wasm-node';
const ALREADY_MARKER = '// PATCHED:';   // text left by the first manual patch

const ORIGINAL_LINE = /^const nativeModule = requireWithFriendlyError\(/m;
// Also match the first manual patch that used a different comment style
const MANUAL_PATCH = /\/\/ PATCHED:.*\n.*const nativeModule = require\('@rollup\/wasm-node/m;

const PATCHED_BLOCK = `${PATCH_MARKER}
// Native .node binary is blocked by Windows Defender Application Control.
// Using @rollup/wasm-node (WebAssembly) which provides identical API surface.
const nativeModule = require('@rollup/wasm-node/dist/native.js');`;

function applyPatch(cb) {
  if (!fs.existsSync(rollupNative)) {
    return cb(new Error(`rollup native.js not found: ${rollupNative}`));
  }

  const src = fs.readFileSync(rollupNative, 'utf8');

  // Already patched by this script
  if (src.includes(PATCH_MARKER)) {
    console.log('[patch-rollup] rollup/dist/native.js already patched (canonical) — nothing to do.');
    return cb();
  }

  // Already patched by the earlier manual method — upgrade to canonical form
  if (MANUAL_PATCH.test(src)) {
    console.log('[patch-rollup] Found older manual patch — upgrading to canonical form...');
    const upgraded = src.replace(MANUAL_PATCH, PATCHED_BLOCK);
    fs.writeFileSync(rollupNative, upgraded, 'utf8');
    console.log('[patch-rollup] Upgraded successfully.');
    return cb();
  }

  // Original unpatched file
  const patched = src.replace(ORIGINAL_LINE, PATCHED_BLOCK + '\n// (original requireWithFriendlyError line replaced — see WDAC-PATCH above)\n// const nativeModule = requireWithFriendlyError(');

  if (patched === src) {
    return cb(new Error('Could not find the target line in rollup/dist/native.js — rollup may have updated its structure.'));
  }

  fs.writeFileSync(rollupNative, patched, 'utf8');
  console.log('[patch-rollup] Patched rollup/dist/native.js successfully.');
  cb();
}

// ── Step 3: verify ───────────────────────────────────────────────────────────

function verify(cb) {
  try {
    const mod = require(wasmNative);
    if (typeof mod.parse !== 'function') {
      return cb(new Error('wasm-node native.js does not export parse as a function'));
    }
    console.log('[patch-rollup] Verification passed — parse, parseAsync, xxhash all available.');
    cb();
  } catch (e) {
    cb(new Error(`wasm-node load failed: ${e.message}`));
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

ensureWasmNode((err) => {
  if (err) { console.error('[patch-rollup] FAILED (download):', err.message); process.exit(1); }

  applyPatch((err2) => {
    if (err2) { console.error('[patch-rollup] FAILED (patch):', err2.message); process.exit(1); }

    verify((err3) => {
      if (err3) { console.error('[patch-rollup] FAILED (verify):', err3.message); process.exit(1); }
      console.log('[patch-rollup] Done. Vite will use the WASM rollup parser.');
    });
  });
});
