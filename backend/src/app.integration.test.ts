import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';
import { redis } from './redis.js';

function signTg(userId: number): string {
  const params = new URLSearchParams();
  params.set('auth_date', String(Math.floor(Date.now() / 1000)));
  params.set('user', JSON.stringify({ id: userId, username: `tg_${userId}`, first_name: 'Test' }));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secret = crypto
    .createHmac('sha256', 'WebAppData')
    .update(config.telegramBotToken)
    .digest();
  const hash = crypto.createHmac('sha256', secret).update(pairs.join('\n')).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('CodePulse v1 API integration (Fastify + Postgres)', () => {
  let app: FastifyInstance;
  const testTgId = 777000000 + Math.floor(Math.random() * 100000);

  beforeAll(async () => {
    await redis.connect().catch(() => {});
    app = await buildApp();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await pool.query('DELETE FROM users WHERE telegram_id = $1', [testTgId]);
    await app.close();
    await pool.end();
    redis.disconnect();
  });

  it('validates HMAC Telegram initData, returns 4 languages x 5 lessons, and handles shop purchases', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/telegram',
      payload: { initData: 'user=%7B%22id%22%3A1%7D&hash=deadbeef' },
    });
    expect(bad.statusCode).toBe(401);

    const good = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/telegram',
      payload: { initData: signTg(testTgId), timezone: 'Europe/Kyiv' },
    });
    expect(good.statusCode).toBe(200);
    const { token, profile } = good.json();
    expect(profile.hearts).toBe(5);
    expect(profile.gems).toBe(100);
    expect(profile.timezone).toBe('Europe/Kyiv');

    const headers = { authorization: `Bearer ${token}` };
    const langsRes = await app.inject({ method: 'GET', url: '/api/v1/languages', headers });
    expect(langsRes.statusCode).toBe(200);
    const langs = langsRes.json().languages;
    expect(langs).toHaveLength(4);
    for (const l of langs) {
      expect(l.totalLessons).toBe(5);
    }

    // Buy streak_freeze (50 gems)
    const buyFreeze = await app.inject({
      method: 'POST',
      url: '/api/v1/shop/buy',
      headers,
      payload: { item: 'streak_freeze' },
    });
    expect(buyFreeze.statusCode).toBe(200);
    expect(buyFreeze.json().profile.gems).toBe(50);
    expect(buyFreeze.json().profile.streakFreezes).toBe(1);

    // Verify leaderboard endpoint with Redis + Postgres first_name query
    const lbRes = await app.inject({ method: 'GET', url: '/api/v1/leaderboard' });
    expect(lbRes.statusCode).toBe(200);
    expect(Array.isArray(lbRes.json().entries)).toBe(true);
  });

  it('enforces 5-step lesson lock, CONSTRAINT_VIOLATION preservation, Rust/C++ Piston proxy & SANDBOX_ERROR, and HEARTS_DEPLETED recovery', async () => {
    const authRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/telegram',
      payload: { initData: signTg(testTgId), timezone: 'Europe/Kyiv' },
    });
    const { token } = authRes.json();
    const headers = { authorization: `Bearer ${token}` };

    const currRes = await app.inject({
      method: 'GET',
      url: '/api/v1/curriculum?language_id=python',
      headers,
    });
    const curr = currRes.json();
    expect(curr.lessons).toHaveLength(5);
    expect(curr.lessons[0].status).toBe('unlocked');
    expect(curr.lessons[1].status).toBe('locked');

    const lesson1Id = curr.lessons[0].id as string;
    const lesson2Id = curr.lessons[1].id as string;

    // Locked lesson -> 403
    const lockedGet = await app.inject({
      method: 'GET',
      url: `/api/v1/lessons/${lesson2Id}`,
      headers,
    });
    expect(lockedGet.statusCode).toBe(403);

    // Check answer stripping
    const l1Detail = (await app.inject({ method: 'GET', url: `/api/v1/lessons/${lesson1Id}`, headers })).json();
    expect(l1Detail.content.steps[1].correctOptionId).toBeUndefined();
    expect(l1Detail.content.steps[2].solution).toBeUndefined();

    const start1 = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/start`,
      headers,
    });
    const { sessionId } = start1.json();

    // CONSTRAINT_VIOLATION on code_slot MUST NOT deduct a heart
    const cf = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: {
        sessionId,
        stepId: 'py1_s5',
        slotValues: { slot_1: 'echo' }, // missing required_tokens ['print']
        clientResult: { status: 'ACCEPTED', message: 'spoofed' },
      },
    });
    expect(cf.json().passed).toBe(false);
    expect(cf.json().heartsLost).toBe(0);
    expect(cf.json().executionResult.status).toBe('CONSTRAINT_VIOLATION');
    expect(cf.json().profile.hearts).toBe(5);

    // Complete all 5 steps of Python Lesson 1
    await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: { sessionId, stepId: 'py1_s1' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: { sessionId, stepId: 'py1_s2', selectedOptionId: 'b' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: {
        sessionId,
        stepId: 'py1_s3',
        slotValues: { slot_1: 'print', slot_2: '"', slot_3: '"' },
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: {
        sessionId,
        stepId: 'py1_s4',
        slotValues: { slot_1: '"Start"' },
        clientResult: { status: 'ACCEPTED', message: 'ok' },
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/check-step`,
      headers,
      payload: {
        sessionId,
        stepId: 'py1_s5',
        slotValues: { slot_1: 'print' },
        clientResult: { status: 'ACCEPTED', message: 'ok' },
      },
    });

    const comp1 = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson1Id}/complete`,
      headers,
      payload: { sessionId, durationMs: 30000 },
    });
    expect(comp1.statusCode).toBe(200);
    expect(comp1.json().xpEarned).toBe(15);
    expect(comp1.json().gemsEarned).toBe(5);
    expect(comp1.json().unlockedNextLessonId).toBe(lesson2Id);

    // Test Rust server_sandbox execution via /api/v1/code/execute with mocked Piston
    const rustCurr = (
      await app.inject({ method: 'GET', url: '/api/v1/curriculum?language_id=rust', headers })
    ).json();
    const rustLesson1Id = rustCurr.lessons[0].id as string;
    const rustStart = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${rustLesson1Id}/start`,
      headers,
    });
    const rustSessionId = rustStart.json().sessionId;

    // Mock Piston 503 -> SANDBOX_ERROR, 0 hearts lost!
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const rustFail = await app.inject({
      method: 'POST',
      url: '/api/v1/code/execute',
      headers,
      payload: {
        lessonId: rustLesson1Id,
        stepIndex: 4,
        sessionId: rustSessionId,
        languageId: 'rust',
        slots: { slot_1: 'println!("Ferris")' },
      },
    });
    expect(rustFail.json().status).toBe('SANDBOX_ERROR');
    expect(rustFail.json().heartsLost).toBe(0);
    expect(rustFail.json().profile.hearts).toBe(5);

    // Mock Piston success -> ACCEPTED!
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          compile: { code: 0 },
          run: { code: 0, stdout: 'Ferris\n', stderr: '' },
        }),
      }),
    );
    const rustPass = await app.inject({
      method: 'POST',
      url: '/api/v1/code/execute',
      headers,
      payload: {
        lessonId: rustLesson1Id,
        stepIndex: 4,
        sessionId: rustSessionId,
        languageId: 'rust',
        slots: { slot_1: 'println!("Ferris")' },
      },
    });
    expect(rustPass.json().status).toBe('ACCEPTED');
    expect(rustPass.json().passed).toBe(true);

    // Burn all 5 hearts via /api/v1/lessons/:id/mistake -> 403 HEARTS_DEPLETED -> Mistake Practice -> +1 heart
    const start2 = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson2Id}/start`,
      headers,
    });
    const session2Id = start2.json().sessionId;
    for (let i = 0; i < 5; i++) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/lessons/${lesson2Id}/mistake`,
        headers,
        payload: {
          sessionId: session2Id,
          stepIndex: 1,
          stepId: 'py2_s2',
          errorStatus: 'QUIZ_WRONG',
        },
      });
    }

    const depleted = await app.inject({
      method: 'POST',
      url: `/api/v1/lessons/${lesson2Id}/start`,
      headers,
    });
    expect(depleted.statusCode).toBe(403);
    expect(depleted.json().error).toBe('HEARTS_DEPLETED');

    const practice = (
      await app.inject({ method: 'GET', url: '/api/v1/practice/mistakes', headers })
    ).json();
    expect(practice.tasks.length).toBeGreaterThan(0);

    const recovered = await app.inject({
      method: 'POST',
      url: '/api/v1/practice/complete',
      headers,
      payload: {
        practiceToken: practice.practiceToken,
        resolvedItems: [{ lessonId: practice.tasks[0].lessonId, stepId: practice.tasks[0].step.id }],
      },
    });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json().profile.hearts).toBe(1);
  });
});
