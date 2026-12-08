import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifySessionToken } from '../services/telegramAuth.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUserId: string;
  }
}

export async function authenticateRequest(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return reply.code(401).send({
      error: 'UNAUTHORIZED',
      message: 'Требуется авторизация для доступа к ресурсу.',
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const payload = verifySessionToken(token);
    request.authUserId = payload.userId;
  } catch {
    return reply.code(401).send({
      error: 'UNAUTHORIZED',
      message: 'Сессия недействительна или истекла.',
    });
  }
}
