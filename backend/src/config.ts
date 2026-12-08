import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://codepulse:codepulse_dev_password@localhost:5434/codepulse',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6381',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? 'dev_bot_token_replace_in_prod',
  jwtSecret: process.env.JWT_SECRET ?? 'codepulse_dev_jwt_secret_change_me_32bytes',
  enableDevAuth:
    process.env.ENABLE_DEV_AUTH === 'true' || process.env.NODE_ENV !== 'production',
  pistonApiUrl:
    process.env.PISTON_API_URL ?? 'https://emkc.org/api/v2/piston/execute',
};
