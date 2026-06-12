export type AppConfig = {
  port: number;
  locale: 'en' | 'ru';
  basePath: string;
  adminPath: string;
  adminPaths: string[];
  adminCookiePath: string;
  jwtSecret: string;
  emailWhitelist: string[];
  cookieName: string;
  cookieMaxAgeMs: number;
  codeTtlMs: number;
  attemptWindowMs: number;
  attemptLimit: number;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  };
};

const required = (env: NodeJS.ProcessEnv, key: string): string => {
  const value = env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

const intFromEnv = (
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min = 1
): number => {
  const raw = env[key];
  if (!raw) {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Environment variable ${key} must be an integer >= ${min}`);
  }
  return value;
};

const boolFromEnv = (env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean => {
  const raw = env[key];
  if (!raw) {
    return fallback;
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  throw new Error(`Environment variable ${key} must be true or false`);
};

const normalizePath = (value: string, key: string): string => {
  if (!value.startsWith('/')) {
    throw new Error(`Environment variable ${key} must start with /`);
  }
  return value.length > 1 ? value.replace(/\/+$/, '') : value;
};

const pathListFromEnv = (env: NodeJS.ProcessEnv): string[] => {
  const raw = env.ADMIN_PATHS || env.ADMIN_PATH || '/admin';
  const paths = raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => normalizePath(value, env.ADMIN_PATHS ? 'ADMIN_PATHS' : 'ADMIN_PATH'));
  const uniquePaths = [...new Set(paths)];

  if (uniquePaths.length === 0) {
    throw new Error('ADMIN_PATHS must contain at least one path');
  }

  return uniquePaths;
};

const localeFromEnv = (env: NodeJS.ProcessEnv): 'en' | 'ru' => {
  const value = env.ADMIN_GATE_LOCALE || 'en';
  if (value === 'en' || value === 'ru') {
    return value;
  }
  throw new Error('Environment variable ADMIN_GATE_LOCALE must be en or ru');
};

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => {
  const adminPaths = pathListFromEnv(env);
  const emailWhitelist = required(env, 'ADMIN_GATE_EMAIL_WHITELIST')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (emailWhitelist.length === 0) {
    throw new Error('ADMIN_GATE_EMAIL_WHITELIST must contain at least one email');
  }

  return {
    port: intFromEnv(env, 'PORT', 3003),
    locale: localeFromEnv(env),
    basePath: normalizePath(env.ADMIN_GATE_BASE_PATH || '/admin-gate', 'ADMIN_GATE_BASE_PATH'),
    adminPath: adminPaths[0],
    adminPaths,
    adminCookiePath: adminPaths.length === 1 ? adminPaths[0] : '/',
    jwtSecret: required(env, 'ADMIN_GATE_JWT_SECRET'),
    emailWhitelist,
    cookieName: env.ADMIN_GATE_COOKIE_NAME || 'admin_gate_session',
    cookieMaxAgeMs: intFromEnv(env, 'ADMIN_GATE_COOKIE_MAX_AGE_SECONDS', 24 * 60 * 60) * 1000,
    codeTtlMs: intFromEnv(env, 'ADMIN_GATE_CODE_TTL_SECONDS', 5 * 60) * 1000,
    attemptWindowMs: intFromEnv(env, 'ADMIN_GATE_ATTEMPT_WINDOW_SECONDS', 10 * 60) * 1000,
    attemptLimit: intFromEnv(env, 'ADMIN_GATE_ATTEMPT_LIMIT', 10),
    smtp: {
      host: required(env, 'SMTP_HOST'),
      port: intFromEnv(env, 'SMTP_PORT', 465),
      secure: boolFromEnv(env, 'SMTP_SECURE', true),
      user: required(env, 'SMTP_USER'),
      pass: required(env, 'SMTP_PASS'),
      from: required(env, 'SMTP_FROM')
    }
  };
};
