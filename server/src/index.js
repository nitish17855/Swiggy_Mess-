import { loadConfig, loadLocalEnvFile } from './config/env.js';
import { createApp } from './app.js';

loadLocalEnvFile();
const config = loadConfig(process.env);
const { app, shutdown } = createApp({ config });

const host = '127.0.0.1';
const server = app.listen(config.port, host, () => {
  console.log('');
  console.log(`  Mess+ server running at http://localhost:${config.port}`);
  console.log(`  Mode: ${config.foodProvider} | Demo controls: ${config.demoControls ? 'enabled' : 'hidden'}`);
  if (config.configErrors.length > 0) {
    console.warn('  Config notes:');
    for (const msg of config.configErrors) {
      console.warn(`    - ${msg}`);
    }
  }
  console.log('');
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(
      `\n  Error: Port ${config.port} is already in use on ${host}.\n` +
        `  Stop the other process or set PORT=<other-port> before running.\n`
    );
  } else {
    console.error('\n  Server failed to start:', err?.message || err);
  }
  process.exit(1);
});

let closing = false;
async function gracefulExit(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n  Shutting down Mess+ (${signal})...`);
  server.close(async () => {
    await shutdown();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 3000).unref?.();
}

process.on('SIGINT', () => gracefulExit('SIGINT'));
process.on('SIGTERM', () => gracefulExit('SIGTERM'));
