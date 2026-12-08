import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { redis } from './redis.js';
import { authRoutes } from './routes/auth.js';
import { profileRoutes } from './routes/profile.js';
import { lessonRoutes } from './routes/lessons.js';
import { sandboxRoutes } from './routes/sandbox.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV !== 'test',
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
    redis: redis.status === 'ready' ? redis : undefined,
  });

  await app.register(authRoutes);
  await app.register(profileRoutes);
  await app.register(lessonRoutes);
  await app.register(sandboxRoutes);

  return app;
}
