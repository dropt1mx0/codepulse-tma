import crypto from 'node:crypto';
import { config } from '../config.js';

export interface TelegramInitUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  language_code?: string;
}

export interface ValidatedTelegramData {
  authDate: number;
  user: TelegramInitUser;
}

const MAX_INIT_DATA_AGE_SECONDS = 24 * 3600; // 24 hours per spec 1.1

/**
 * Validates Telegram Mini App window.Telegram.WebApp.initData using HMAC-SHA256
 * with WebAppData secret key and 24-hour auth_date freshness check.
 */
export function validateTelegramInitData(
  initData: string,
  botToken: string = config.telegramBotToken,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): ValidatedTelegramData {
  if (!initData || typeof initData !== 'string') {
    throw new Error('MISSING_INIT_DATA');
  }

  const params = new URLSearchParams(initData);
  const providedHash = params.get('hash');
  const authDateRaw = params.get('auth_date');
  const userRaw = params.get('user');

  if (!providedHash || !authDateRaw || !userRaw) {
    throw new Error('MALFORMED_INIT_DATA');
  }

  const authDate = Number(authDateRaw);
  if (!Number.isFinite(authDate) || authDate <= 0) {
    throw new Error('INVALID_AUTH_DATE');
  }

  if (nowSeconds - authDate > MAX_INIT_DATA_AGE_SECONDS || authDate > nowSeconds + 60) {
    throw new Error('EXPIRED_INIT_DATA');
  }

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const providedBuf = Buffer.from(providedHash, 'hex');
  const computedBuf = Buffer.from(computedHash, 'hex');
  if (
    providedBuf.length !== computedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, computedBuf)
  ) {
    throw new Error('INVALID_SIGNATURE');
  }

  let parsedUser: TelegramInitUser;
  try {
    parsedUser = JSON.parse(userRaw) as TelegramInitUser;
  } catch {
    throw new Error('INVALID_USER_JSON');
  }

  if (!parsedUser || typeof parsedUser.id !== 'number') {
    throw new Error('INVALID_USER_ID');
  }

  return { authDate, user: parsedUser };
}

export interface SessionPayload {
  userId: string;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signSessionToken(
  userId: string,
  ttlSeconds = 7 * 24 * 3600,
  secret: string = config.jwtSecret,
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      userId,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    } satisfies SessionPayload),
  );
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${signature}`;
}

export function verifySessionToken(
  token: string,
  secret: string = config.jwtSecret,
): SessionPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_TOKEN_FORMAT');
  }
  const [header, payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest(),
  );
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('INVALID_TOKEN_SIGNATURE');
  }
  const decoded = JSON.parse(base64UrlDecode(payload)) as SessionPayload;
  if (!decoded.userId || decoded.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('EXPIRED_TOKEN');
  }
  return decoded;
}
