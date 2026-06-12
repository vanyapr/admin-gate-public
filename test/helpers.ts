import type { AppConfig } from '../src/config';

export const testConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  port: 3003,
  locale: 'en',
  basePath: '/admin-gate',
  adminPath: '/admin',
  adminPaths: ['/admin'],
  adminCookiePath: '/admin',
  sessionToken: 'test_session_token_with_at_least_32_chars',
  emailWhitelist: ['owner@example.com'],
  cookieName: 'admin_gate_session',
  cookieMaxAgeMs: 60_000,
  codeTtlMs: 300_000,
  attemptWindowMs: 600_000,
  attemptLimit: 10,
  smtp: {
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    user: 'mailer@example.com',
    pass: 'secret',
    from: 'Admin Gate <mailer@example.com>'
  },
  ...overrides
});
