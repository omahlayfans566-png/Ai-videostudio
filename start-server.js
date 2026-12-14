/**
 * AI Story Video Generator — Backend Launcher
 *
 * Loads the Express server in-process via ts-node.
 * Works from cmd, PowerShell, Windows Terminal, and the IDE terminal
 * regardless of spaces in the workspace path.
 *
 * Port-in-use is detected before starting and reported clearly.
 */
'use strict';

const path = require('path');
const net = require('net');

const ROOT = __dirname;
const serverDir = path.join(ROOT, 'server');
const PORT = parseInt(process.env.PORT || '3001', 10);

// ── Prerequisite checks ──────────────────────────────────────────────────────

function checkDir(p, label) {
  const fs = require('fs');
  if (!fs.existsSync(p)) {
    console.error(`[startup] ${label} not found: ${p}`);
    console.error('[startup] Run setup first: install server dependencies in ./server/');
    process.exit(1);
  }
}

checkDir(path.join(serverDir, 'node_modules', 'ts-node'), 'ts-node');
checkDir(path.join(serverDir, 'node_modules', 'better-sqlite3'), 'better-sqlite3');
checkDir(path.join(serverDir, 'src', 'index.ts'), 'server/src/index.ts');

// ── Port availability check ──────────────────────────────────────────────────

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', (err) => {
      resolve(err.code !== 'EADDRINUSE' ? true : false);
    });
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

async function main() {
  const free = await isPortFree(PORT);
  if (!free) {
    console.error(`\n[startup] ERROR: Port ${PORT} is already in use.`);
    console.error(`[startup] Another process is listening on :${PORT}.`);
    console.error('[startup] Options:');
    console.error(`[startup]   • Kill it:    netstat -ano | findstr :${PORT}  then  taskkill /F /PID <pid>`);
    console.error(`[startup]   • Change port: set PORT=3002 in server/.env`);
    process.exit(1);
  }

  // ── Load server ─────────────────────────────────────────────────────────────
  process.env.NODE_ENV = process.env.NODE_ENV || 'development';
  process.chdir(serverDir);

  require(path.join(serverDir, 'node_modules', 'ts-node')).register({
    project: path.join(serverDir, 'tsconfig.json'),
    transpileOnly: true,
  });

  require(path.join(serverDir, 'src', 'index'));
}

main().catch((err) => {
  console.error('[startup] Unexpected error:', err.message);
  process.exit(1);
});
