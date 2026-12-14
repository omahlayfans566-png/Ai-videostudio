/**
 * scripts/install-sqlite-prebuilt.js
 *
 * Problem
 * -------
 * better-sqlite3 compiles a native .node binary during npm install.
 * On this machine that compilation is blocked / interrupted because:
 *   1. The workspace is on OneDrive (slow, causes npm timeout).
 *   2. Windows AppControl may block the resulting unsigned binary.
 *
 * Solution
 * --------
 * Download the official prebuilt binary for the exact Node.js version
 * in use and place it at the path better-sqlite3 expects, completely
 * bypassing node-gyp compilation.
 *
 * Run as: node scripts/install-sqlite-prebuilt.js
 * Or via: npm run install-sqlite  (see server/package.json)
 */

'use strict';

const https = require('https');
const path  = require('path');
const fs    = require('fs');
const zlib  = require('zlib');

const ROOT      = path.join(__dirname, '..');
const serverDir = path.join(ROOT, 'server');

// Determine target: Node version → MODULE_VERSION mapping
// Source: https://nodejs.org/en/download/releases
const NODE_MODULE_VERSIONS = {
  18: 108, 19: 111, 20: 115, 21: 120, 22: 127, 23: 131, 24: 137, 25: 141, 26: 147,
};

const nodeMajor = parseInt(process.version.replace('v', '').split('.')[0], 10);
const moduleVer = NODE_MODULE_VERSIONS[nodeMajor];

if (!moduleVer) {
  console.error(`[sqlite-prebuilt] No known MODULE_VERSION for Node ${nodeMajor}.`);
  process.exit(1);
}

const platform = process.platform;   // win32
const arch     = process.arch;       // x64

// Get installed better-sqlite3 version
const pkgPath = path.join(serverDir, 'node_modules', 'better-sqlite3', 'package.json');
if (!fs.existsSync(pkgPath)) {
  console.error('[sqlite-prebuilt] better-sqlite3 not found in server/node_modules.');
  console.error('[sqlite-prebuilt] Run npm install --ignore-scripts in server/ first.');
  process.exit(1);
}

const bsVersion = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
const fileName  = `better-sqlite3-v${bsVersion}-node-v${moduleVer}-${platform}-${arch}.tar.gz`;
const url       = `https://github.com/WiseLibs/better-sqlite3/releases/download/v${bsVersion}/${fileName}`;
const destDir   = path.join(serverDir, 'node_modules', 'better-sqlite3', 'build', 'Release');
const binary    = path.join(destDir, 'better_sqlite3.node');

console.log(`[sqlite-prebuilt] Node ${process.version} → MODULE_VERSION ${moduleVer}`);
console.log(`[sqlite-prebuilt] better-sqlite3 v${bsVersion}`);
console.log(`[sqlite-prebuilt] Target binary: ${fileName}`);

// Already installed?
if (fs.existsSync(binary) && fs.statSync(binary).size > 100000) {
  console.log('[sqlite-prebuilt] Binary already present — verifying...');
  try {
    const Database = require(path.join(serverDir, 'node_modules', 'better-sqlite3'));
    const db = new Database(':memory:');
    db.exec('CREATE TABLE t (x INTEGER)');
    db.prepare('INSERT INTO t VALUES (?)').run(1);
    const row = db.prepare('SELECT x FROM t').get();
    db.close();
    console.log(`[sqlite-prebuilt] Existing binary works (smoke test: x=${row.x}). Nothing to do.`);
    process.exit(0);
  } catch {
    console.log('[sqlite-prebuilt] Existing binary failed smoke test — re-downloading...');
  }
}

fs.mkdirSync(destDir, { recursive: true });

// Get tar-fs from server node_modules
let tar;
try {
  tar = require(path.join(serverDir, 'node_modules', 'tar-fs'));
} catch (e) {
  console.error('[sqlite-prebuilt] tar-fs not found. Run npm install --ignore-scripts in server/ first.');
  process.exit(1);
}

function download(dlUrl, cb) {
  https.get(dlUrl, (res) => {
    if (res.statusCode === 301 || res.statusCode === 302) return download(res.headers.location, cb);
    if (res.statusCode === 404) return cb(new Error(`Prebuilt binary not found: ${dlUrl}`));
    if (res.statusCode !== 200) return cb(new Error(`HTTP ${res.statusCode}`));
    cb(null, res);
  }).on('error', cb);
}

console.log(`[sqlite-prebuilt] Downloading from GitHub...`);

download(url, (err, stream) => {
  if (err) {
    console.error('[sqlite-prebuilt] Download failed:', err.message);
    console.error('[sqlite-prebuilt] You may need to compile from source: cd server && npm install');
    process.exit(1);
  }

  stream
    .pipe(zlib.createGunzip())
    .pipe(tar.extract(destDir, {
      // Strip directory prefix — keep only the .node file
      map:    (h) => { h.name = path.basename(h.name); return h; },
      ignore: (n) => !n.endsWith('.node'),
    }))
    .on('finish', () => {
      if (!fs.existsSync(binary)) {
        console.error('[sqlite-prebuilt] Extraction finished but binary not found.');
        process.exit(1);
      }

      // Smoke test
      try {
        // Clear require cache so we pick up the new binary
        delete require.cache[require.resolve(path.join(serverDir, 'node_modules', 'better-sqlite3'))];
        const Database = require(path.join(serverDir, 'node_modules', 'better-sqlite3'));
        const db = new Database(':memory:');
        db.exec('CREATE TABLE t (x INTEGER)');
        db.prepare('INSERT INTO t VALUES (?)').run(99);
        const row = db.prepare('SELECT x FROM t').get();
        db.close();
        console.log(`[sqlite-prebuilt] Smoke test passed (x=${row.x}). Binary is ready.`);
      } catch (e) {
        console.error('[sqlite-prebuilt] Smoke test failed:', e.message);
        process.exit(1);
      }
    })
    .on('error', (e) => {
      console.error('[sqlite-prebuilt] Extraction error:', e.message);
      process.exit(1);
    });
});
