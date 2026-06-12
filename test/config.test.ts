import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const validEnv = {
  ADMIN_GATE_SESSION_TOKEN: 'test_session_token_with_at_least_32_chars',
  ADMIN_GATE_EMAIL_WHITELIST: ' Owner@Example.com, admin@example.com ',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'mailer@example.com',
  SMTP_PASS: 'password',
  SMTP_FROM: 'Admin Gate <mailer@example.com>'
};

describe('loadConfig', () => {
  it('loads required and optional values from env', () => {
    expect(loadConfig(validEnv)).toMatchObject({
      port: 3003,
      locale: 'en',
      basePath: '/admin-gate',
      adminPath: '/admin',
      adminPaths: ['/admin'],
      adminCookiePath: '/admin',
      sessionToken: 'test_session_token_with_at_least_32_chars',
      emailWhitelist: ['owner@example.com', 'admin@example.com'],
      smtp: {
        port: 587,
        secure: false
      }
    });
  });

  it('uses default SMTP secure value when env is omitted', () => {
    const { SMTP_SECURE, ...env } = validEnv;

    expect(loadConfig(env).smtp.secure).toBe(true);
  });

  it('accepts true boolean values', () => {
    expect(loadConfig({ ...validEnv, SMTP_SECURE: 'true' }).smtp.secure).toBe(true);
  });

  it('accepts Russian locale', () => {
    expect(loadConfig({ ...validEnv, ADMIN_GATE_LOCALE: 'ru' }).locale).toBe('ru');
  });

  it('loads multiple protected paths from ADMIN_PATHS', () => {
    expect(loadConfig({ ...validEnv, ADMIN_PATHS: '/admin, /makaroshki, /admin' })).toMatchObject({
      adminPath: '/admin',
      adminPaths: ['/admin', '/makaroshki'],
      adminCookiePath: '/'
    });
  });

  it('rejects missing required values', () => {
    expect(() => loadConfig({ ...validEnv, SMTP_PASS: '' })).toThrow(
      'Missing required environment variable: SMTP_PASS'
    );
  });

  it('rejects empty whitelist', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_GATE_EMAIL_WHITELIST: ' ,' })).toThrow(
      'ADMIN_GATE_EMAIL_WHITELIST must contain at least one email'
    );
  });

  it('rejects invalid integers', () => {
    expect(() => loadConfig({ ...validEnv, PORT: 'nope' })).toThrow(
      'Environment variable PORT must be an integer >= 1'
    );
  });

  it('rejects invalid booleans', () => {
    expect(() => loadConfig({ ...validEnv, SMTP_SECURE: 'yes' })).toThrow(
      'Environment variable SMTP_SECURE must be true or false'
    );
  });

  it('rejects invalid locale values', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_GATE_LOCALE: 'de' })).toThrow(
      'Environment variable ADMIN_GATE_LOCALE must be en or ru'
    );
  });

  it('rejects weak session tokens', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_GATE_SESSION_TOKEN: 'short' })).toThrow(
      'Environment variable ADMIN_GATE_SESSION_TOKEN must be at least 32 chars'
    );
  });

  it('rejects cookie names nginx cannot read through $cookie_* variables', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_GATE_COOKIE_NAME: 'admin-gate-session' })).toThrow(
      'Environment variable ADMIN_GATE_COOKIE_NAME must contain only letters, digits, and underscores'
    );
  });

  it('rejects paths without a leading slash', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_GATE_BASE_PATH: 'admin-gate' })).toThrow(
      'Environment variable ADMIN_GATE_BASE_PATH must start with /'
    );
  });

  it('rejects protected paths without a leading slash', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_PATHS: '/admin,makaroshki' })).toThrow(
      'Environment variable ADMIN_PATHS must start with /'
    );
  });

  it('rejects an empty protected path list', () => {
    expect(() => loadConfig({ ...validEnv, ADMIN_PATHS: ' , ' })).toThrow(
      'ADMIN_PATHS must contain at least one path'
    );
  });

  it('trims trailing slashes from paths', () => {
    expect(loadConfig({ ...validEnv, ADMIN_GATE_BASE_PATH: '/gate/' }).basePath).toBe('/gate');
  });

  it('keeps root path unchanged', () => {
    expect(loadConfig({ ...validEnv, ADMIN_GATE_BASE_PATH: '/' }).basePath).toBe('/');
  });
});
