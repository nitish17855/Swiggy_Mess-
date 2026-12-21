import { loadConfig } from '../server/src/config/env.js';
import { createApp } from '../server/src/app.js';

const config = loadConfig({
  ...process.env,
  FOOD_PROVIDER: 'mock',
  PORT: '4199',
  DEMO_CONTROLS: 'true',
});

const { app, shutdown } = createApp({ config });
const server = app.listen(4199, '127.0.0.1', () => {
  console.log('[e2e-server] Listening on http://127.0.0.1:4199');
});

const stop = () => {
  server.close(async () => {
    await shutdown();
    process.exit(0);
  });
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
