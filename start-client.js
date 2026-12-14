/**
 * AI Story Video Generator — Frontend Launcher
 *
 * Starts the Vite dev server in-process.
 * Works from cmd, PowerShell, Windows Terminal, and the IDE terminal.
 *
 * Uses @rollup/wasm-node so no native .node binary is needed
 * (required because Windows AppControl policy blocks downloaded .node files).
 */
'use strict';

const path = require('path');
const fs = require('fs');
const net = require('net');

const ROOT = __dirname;
const clientDir = path.join(ROOT, 'client');
const PORT = 5173;

// ── Prerequisite checks ──────────────────────────────────────────────────────

if (!fs.existsSync(path.join(clientDir, 'node_modules', 'vite'))) {
  console.error('[startup] vite not found in client/node_modules.');
  console.error('[startup] Run: cd client && npm install');
  process.exit(1);
}

if (!fs.existsSync(path.join(clientDir, 'node_modules', '@rollup', 'wasm-node'))) {
  console.error('[startup] @rollup/wasm-node not found.');
  console.error('[startup] Run: node scripts/patch-rollup.js');
  process.exit(1);
}

// ── Port check ───────────────────────────────────────────────────────────────

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => { tester.close(() => resolve(true)); });
    tester.listen(port, '127.0.0.1');
  });
}

async function main() {
  const free = await isPortFree(PORT);
  if (!free) {
    console.error(`\n[startup] ERROR: Port ${PORT} is already in use.`);
    console.error(`[startup] Kill it: netstat -ano | findstr :${PORT}  then  taskkill /F /PID <pid>`);
    process.exit(1);
  }

  // ── Start Vite ──────────────────────────────────────────────────────────────
  process.chdir(clientDir);

  const vite = require(path.join(clientDir, 'node_modules', 'vite'));

  try {
    const server = await vite.createServer({
      configFile: path.join(clientDir, 'vite.config.ts'),
      root: clientDir,
    });
    await server.listen();
    server.printUrls();
  } catch (e) {
    console.error('[startup] Vite failed to start:', e.message);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[startup] Unexpected error:', err.message);
  process.exit(1);
});
