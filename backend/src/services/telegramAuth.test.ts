import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateTelegramInitData } from './telegramAuth.js';

function createSignedInitData(
  botToken: string,
  user: Record<string, unknown>,
  authDate: number,
): string {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', JSON.stringify(user));

  const pairs: string[] = [];
  for (const [k, v] of params.entries()) {
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('validateTelegramInitData', () => {
  const botToken = '123456:ABC-DEF_test_token';
  const nowSec = 1_750_000_000;

  it('validates genuine HMAC-SHA256 signed initData within 24h window', () => {
    const initData = createSignedInitData(
      botToken,
      { id: 424242, username: 'alice_dev', first_name: 'Alice' },
      nowSec - 300,
    );
    const res = validateTelegramInitData(initData, botToken, nowSec);
    expect(res.user.id).toBe(424242);
    expect(res.user.username).toBe('alice_dev');
  });

  it('rejects tampered user payload with INVALID_SIGNATURE', () => {
    const initData = createSignedInitData(
      botToken,
      { id: 424242, username: 'alice_dev' },
      nowSec - 60,
    );
    const tampered = initData.replace('424242', '999999');
    expect(() => validateTelegramInitData(tampered, botToken, nowSec)).toThrow(
      'INVALID_SIGNATURE',
    );
  });

  it('rejects initData older than 24 hours', () => {
    const initData = createSignedInitData(
      botToken,
      { id: 424242 },
      nowSec - 24 * 3600 - 10,
    );
    expect(() => validateTelegramInitData(initData, botToken, nowSec)).toThrow(
      'EXPIRED_INIT_DATA',
    );
  });
});
