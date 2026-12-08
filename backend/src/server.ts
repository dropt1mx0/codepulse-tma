import { config } from './config.js';
import { buildApp } from './app.js';
import { redis } from './redis.js';

async function start() {
  try {
    await redis.connect().catch(() => {
      console.warn('[redis] starting without active Redis connection');
    });
    const app = await buildApp();
    await app.listen({ port: config.port, host: '0.0.0.0' });
    console.log(`CodePulse Backend listening on http://0.0.0.0:${config.port}`);
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
