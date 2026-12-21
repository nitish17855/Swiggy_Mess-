// Portable Windows-friendly dev launcher:
// Starts Express API (PORT || 4174) and Vite (5173) under one command,
// waits for API readiness, streams logs, propagates errors, and cleans up children on exit.

import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalEnvFile } from '../server/src/config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

loadLocalEnvFile(path.join(rootDir, '.env'));

process.env.SWIGGY_OAUTH_REDIRECT_URI ||= 'http://localhost:5173/api/connect/swiggy/callback';
const apiPort = Number(process.env.PORT || 4174);
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const serverEntry = path.join(rootDir, 'server', 'src', 'index.js');

const children = new Set();
let shuttingDown = false;

function stopAll(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  }
  setTimeout(() => {
    for (const child of children) {
      if (!child.killed) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    process.exit(exitCode);
  }, 800).unref?.();
}

function waitForHealth(port, timeoutMs = 10_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (shuttingDown) return reject(new Error('Shutdown requested'));
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve();
        retry();
      });
      req.on('error', retry);
      req.setTimeout(500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`API server did not become ready on port ${port} within ${timeoutMs}ms.`));
      }
      setTimeout(attempt, 120);
    };
    attempt();
  });
}

function launch(name, args) {
  const child = spawn(process.execPath, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(apiPort) },
  });
  children.add(child);
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!shuttingDown) {
      const reason = signal ? `signal ${signal}` : `code ${code}`;
      console.error(`\n[dev] ${name} exited (${reason}). Stopping remaining processes.`);
      stopAll(code && code !== 0 ? code : 1);
    }
  });
  child.on('error', (err) => {
    console.error(`\n[dev] Failed to start ${name}: ${err.message}`);
    stopAll(1);
  });
  return child;
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

launch('api', [serverEntry]);

waitForHealth(apiPort)
  .then(() => {
    console.log(`\n[dev] API ready on http://127.0.0.1:${apiPort}`);
    console.log('[dev] Starting Vite dev server on http://localhost:5173 ...\n');
    launch('vite', [viteBin, '--config', path.join(rootDir, 'vite.config.js')]);
  })
  .catch((err) => {
    console.error(`\n[dev] ${err.message}`);
    stopAll(1);
  });