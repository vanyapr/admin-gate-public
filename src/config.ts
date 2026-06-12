/**
 * Fully parsed runtime configuration.
 *
 * The rest of the app receives this typed object instead of reading
 * process.env directly. That gives one startup-time validation point, keeps
 * request handlers free from parsing logic, and makes tests explicit: they can
 * construct an AppConfig without mutating global environment variables.
 */
export type AppConfig = {
  port: number;
  locale: 'en' | 'ru';
  basePath: string;
  adminPath: string;
  adminPaths: string[];
  adminCookiePath: string;
  sessionToken: string;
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

/**
 * Read a mandatory environment variable.
 *
 * Missing secrets or SMTP settings should fail at process startup, not halfway
 * through a user login attempt. Returning only non-empty strings also prevents
 * silent misconfiguration where a variable exists but contains an empty value.
 */
const required = (env: NodeJS.ProcessEnv, key: string): string => {
  const value = env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

/**
 * Parse integer environment variables with a default and minimum.
 *
 * Environment variables arrive as strings, but ports and TTLs must be numeric
 * before the app starts accepting traffic. Rejecting invalid values early keeps
 * production behavior predictable: a bad deploy fails loudly instead of running
 * with NaN, zero TTLs, or negative limits.
 */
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

/**
 * Parse strict boolean environment variables.
 *
 * Only `true` and `false` are accepted because permissive parsing causes
 * expensive mistakes: `yes`, `1`, or misspellings can silently change SMTP TLS
 * behavior. The expected result is boring deployment config that either parses
 * exactly or refuses to start.
 */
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

/**
 * Normalize route-like path settings.
 *
 * All public paths must be absolute nginx/browser paths starting with `/`.
 * Trailing slashes are removed so `/admin` and `/admin/` do not become two
 * different deployment shapes. The root path is preserved as `/` because
 * stripping it would create an invalid empty path.
 */
const normalizePath = (value: string, key: string): string => {
  if (!value.startsWith('/')) {
    throw new Error(`Environment variable ${key} must start with /`);
  }
  return value.length > 1 ? value.replace(/\/+$/, '') : value;
};

/**
 * Read protected route prefixes from environment.
 *
 * `ADMIN_PATHS` is the current multi-path setting. `ADMIN_PATH` is kept as a
 * compatibility fallback for older single-path deployments. The list is split,
 * trimmed, normalized, and deduplicated so nginx templates and cookie scoping
 * receive one stable representation.
 */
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

/**
 * Parse the active locale.
 *
 * The application intentionally supports a small known locale set backed by
 * local files. Rejecting unknown values is simpler and safer than falling back
 * silently: a deployment typo should be visible during startup.
 */
const localeFromEnv = (env: NodeJS.ProcessEnv): 'en' | 'ru' => {
  const value = env.ADMIN_GATE_LOCALE || 'en';
  if (value === 'en' || value === 'ru') {
    return value;
  }
  throw new Error('Environment variable ADMIN_GATE_LOCALE must be en or ru');
};

/**
 * Validate the cookie name used by both Express and nginx.
 *
 * The nginx fast path reads cookies through variables such as
 * `$cookie_admin_gate_session`. Keeping names to letters, digits, and
 * underscores avoids config-generation surprises and still covers the boring
 * production case this project is built for.
 */
const cookieNameFromEnv = (env: NodeJS.ProcessEnv): string => {
  const value = env.ADMIN_GATE_COOKIE_NAME || 'admin_gate_session';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error(
      'Environment variable ADMIN_GATE_COOKIE_NAME must contain only letters, digits, and underscores'
    );
  }
  return value;
};

/**
 * Read the opaque session token nginx compares on every protected request.
 *
 * This token is intentionally static until rotation. After a successful code
 * check, the app writes it into an HTTP-only cookie; nginx then compares the
 * cookie value locally without calling the app container. The character set is
 * restricted so the same value can be safely rendered into nginx config.
 */
const sessionTokenFromEnv = (env: NodeJS.ProcessEnv): string => {
  const value = required(env, 'ADMIN_GATE_SESSION_TOKEN');
  if (!/^[A-Za-z0-9_-]{32,}$/.test(value)) {
    throw new Error(
      'Environment variable ADMIN_GATE_SESSION_TOKEN must be at least 32 chars and contain only letters, digits, underscores, or hyphens'
    );
  }
  return value;
};

/**
 * Convert process environment into AppConfig.
 *
 * This function is the only place that knows environment variable names. It
 * validates required values, converts seconds to milliseconds for runtime use,
 * normalizes the allowlist, and derives cookie scope. With one protected path,
 * the session cookie can be scoped narrowly to that path. With multiple paths,
 * the cookie must be scoped to `/` so the browser sends it to every protected
 * prefix nginx may check.
 */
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
    sessionToken: sessionTokenFromEnv(env),
    emailWhitelist,
    cookieName: cookieNameFromEnv(env),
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
