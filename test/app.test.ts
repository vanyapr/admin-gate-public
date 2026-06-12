import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, getClientIp, handleExpressError, resetStoresForTests } from '../src/app';
import { testConfig } from './helpers';

describe('admin gate app', () => {
  beforeEach(() => {
    resetStoresForTests();
  });

  it('renders the email form', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app).get('/admin-gate');

    expect(response.status).toBe(200);
    expect(response.text).toContain('<html lang="en">');
    expect(response.text).toContain('<style>');
    expect(response.text).not.toContain('/admin-gate/assets');
    expect(response.text).toContain('Access check');
    expect(response.text).toContain('Continue');
    expect(response.text).not.toContain('Admin Gate');
    expect(response.text).not.toContain('admin panel');
  });

  it('renders the Russian email form', async () => {
    const app = createApp({
      config: testConfig({ locale: 'ru' }),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app).get('/admin-gate');

    expect(response.status).toBe(200);
    expect(response.text).toContain('<html lang="ru">');
    expect(response.text).toContain('Проверка доступа');
    expect(response.text).toContain('Продолжить');
    expect(response.text).not.toContain('Admin Gate');
    expect(response.text).not.toContain('админ');
  });

  it('rejects malformed code requests', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app).post('/admin-gate/request-code').type('form').send({});

    expect(response.status).toBe(400);
  });

  it('rejects emails outside whitelist', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'stranger@example.com' });

    expect(response.status).toBe(403);
  });

  it('sends a code and renders code entry page', async () => {
    const sendCode = vi.fn().mockResolvedValue(undefined);
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode },
      generateCode: () => '123456'
    });

    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'Owner@Example.com' });

    expect(requestCode.status).toBe(302);
    expect(requestCode.headers.location).toBe('/admin-gate/enter-code');
    expect(sendCode).toHaveBeenCalledWith('owner@example.com', '123456');

    const enterCode = await request(app)
      .get('/admin-gate/enter-code')
      .set('Cookie', requestCode.headers['set-cookie']);

    expect(enterCode.status).toBe(200);
    expect(enterCode.text).toContain('owner@example.com');
    expect(enterCode.text).toContain('Code sent to owner@example.com');
    expect(enterCode.text).toContain('autocomplete="one-time-code"');
  });

  it('uses the default six-digit code generator', async () => {
    const sendCode = vi.fn().mockResolvedValue(undefined);
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode }
    });

    const response = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    expect(response.status).toBe(302);
    expect(sendCode.mock.calls[0][1]).toMatch(/^\d{6}$/);
  });

  it('redirects code entry without current email cookie', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app).get('/admin-gate/enter-code');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/admin-gate');
  });

  it('returns 500 if mail delivery fails', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn().mockRejectedValue(new Error('smtp failed')) },
      generateCode: () => '123456'
    });

    const response = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    expect(response.status).toBe(500);
  });

  it('rate limits repeated attempts', async () => {
    const app = createApp({
      config: testConfig({ attemptLimit: 1 }),
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      generateCode: () => '123456'
    });

    await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });
    const response = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    expect(response.status).toBe(429);
  });

  it('rate limits repeated verify attempts', async () => {
    const app = createApp({
      config: testConfig({ attemptLimit: 1 }),
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      generateCode: () => '123456'
    });

    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '000000' });
    const response = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '000000' });

    expect(response.status).toBe(429);
  });

  it('rejects malformed verify requests', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const response = await request(app).post('/admin-gate/verify-code').type('form').send({});

    expect(response.status).toBe(400);
  });

  it('rejects wrong or expired codes', async () => {
    let currentTime = 1_000;
    const app = createApp({
      config: testConfig({ codeTtlMs: 100 }),
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      now: () => currentTime,
      generateCode: () => '123456'
    });

    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    const wrong = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '000000' });

    currentTime = 1_200;
    const expired = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '123456' });

    expect(wrong.status).toBe(401);
    expect(expired.status).toBe(401);
  });

  it('sets a session cookie after successful code verification', async () => {
    const config = testConfig();
    const app = createApp({
      config,
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      generateCode: () => '123456'
    });

    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .type('form')
      .send({ email: 'owner@example.com' });

    const verify = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '123456' });

    expect(verify.status).toBe(302);
    expect(verify.headers.location).toBe('/admin-gate/redirect');
    const cookies = Array.isArray(verify.headers['set-cookie'])
      ? verify.headers['set-cookie']
      : [verify.headers['set-cookie']];
    expect(cookies.join(';')).toContain(`${config.cookieName}=`);
    expect(cookies.join(';')).toContain(`${config.cookieName}=${config.sessionToken}`);

    const check = await request(app).get('/admin-gate/check').set('Cookie', verify.headers['set-cookie']);
    expect(check.status).toBe(204);
  });

  it('uses a custom protected path for session cookies and redirects', async () => {
    const config = testConfig({
      adminPath: '/makaroshki',
      adminPaths: ['/makaroshki'],
      adminCookiePath: '/makaroshki'
    });
    const app = createApp({
      config,
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      generateCode: () => '123456'
    });

    const gate = await request(app).get('/admin-gate?return_to=/makaroshki/settings');
    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .set('Cookie', gate.headers['set-cookie'])
      .type('form')
      .send({ email: 'owner@example.com' });

    const verify = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '123456' });
    const cookies = Array.isArray(verify.headers['set-cookie'])
      ? verify.headers['set-cookie']
      : [verify.headers['set-cookie']];
    const redirect = await request(app)
      .get('/admin-gate/redirect')
      .set('Cookie', [...gate.headers['set-cookie'], ...cookies]);

    expect(cookies.join(';')).toContain('Path=/makaroshki');
    expect(redirect.text).toContain('/makaroshki/settings');
  });

  it('treats protected paths as raw nginx-style prefixes', async () => {
    const config = testConfig({
      adminPath: '/wp-admin',
      adminPaths: ['/wp-admin'],
      adminCookiePath: '/wp-admin'
    });
    const app = createApp({
      config,
      mailer: { sendCode: vi.fn() }
    });

    const gate = await request(app).get('/admin-gate?return_to=/wp-admin.jpg');
    const redirect = await request(app).get('/admin-gate/redirect').set('Cookie', gate.headers['set-cookie']);

    expect(redirect.text).toContain('data-return-to="/wp-admin.jpg"');
  });

  it('uses a root-scoped session cookie for multiple protected paths', async () => {
    const config = testConfig({
      adminPath: '/admin',
      adminPaths: ['/admin', '/makaroshki'],
      adminCookiePath: '/'
    });
    const app = createApp({
      config,
      mailer: { sendCode: vi.fn().mockResolvedValue(undefined) },
      generateCode: () => '123456'
    });

    const gate = await request(app).get('/admin-gate?return_to=/makaroshki/reports?tab=today');
    const requestCode = await request(app)
      .post('/admin-gate/request-code')
      .set('Cookie', gate.headers['set-cookie'])
      .type('form')
      .send({ email: 'owner@example.com' });

    const verify = await request(app)
      .post('/admin-gate/verify-code')
      .set('Cookie', requestCode.headers['set-cookie'])
      .type('form')
      .send({ code: '123456' });
    const cookies = Array.isArray(verify.headers['set-cookie'])
      ? verify.headers['set-cookie']
      : [verify.headers['set-cookie']];
    const redirect = await request(app)
      .get('/admin-gate/redirect')
      .set('Cookie', [...gate.headers['set-cookie'], ...cookies]);

    expect(cookies.join(';')).toContain('Path=/');
    expect(redirect.text).toContain('/makaroshki/reports?tab=today');
  });

  it('falls back to the first protected path for unsafe return targets', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const gate = await request(app).get('/admin-gate?return_to=https://evil.example/admin');
    const redirect = await request(app).get('/admin-gate/redirect').set('Cookie', gate.headers['set-cookie']);

    expect(redirect.text).toContain('data-return-to="/admin"');
    expect(redirect.text).not.toContain('evil.example');
  });

  it('uses the first return target when query parser receives repeated values', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const gate = await request(app).get('/admin-gate?return_to=/admin/reports&return_to=/admin/other');
    const redirect = await request(app).get('/admin-gate/redirect').set('Cookie', gate.headers['set-cookie']);

    expect(redirect.text).toContain('data-return-to="/admin/reports"');
  });

  it('rejects missing or invalid session cookies', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const missing = await request(app).get('/admin-gate/check');
    const invalid = await request(app).get('/admin-gate/check').set('Cookie', 'admin_gate_session=bad');
    const valid = await request(app)
      .get('/admin-gate/check')
      .set('Cookie', `admin_gate_session=${testConfig().sessionToken}`);

    expect(missing.status).toBe(401);
    expect(invalid.status).toBe(401);
    expect(valid.status).toBe(204);
  });

  it('renders redirect page and returns 404 for unknown routes', async () => {
    const app = createApp({
      config: testConfig(),
      mailer: { sendCode: vi.fn() }
    });

    const redirect = await request(app).get('/admin-gate/redirect');
    const missing = await request(app).get('/missing');

    expect(redirect.status).toBe(200);
    expect(redirect.text).toContain('Access confirmed');
    expect(redirect.text).toContain('data-return-to="/admin"');
    expect(missing.status).toBe(404);
  });

  it('sends a plain 500 from the express error handler', () => {
    const status = vi.fn().mockReturnThis();
    const send = vi.fn();

    handleExpressError(
      new Error('boom'),
      {} as never,
      { status, send } as never,
      vi.fn() as never
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(send).toHaveBeenCalledWith('Internal server error');
  });

  it('resolves client ip fallbacks', () => {
    expect(getClientIp({ ip: '127.0.0.1', socket: {} } as never)).toBe('127.0.0.1');
    expect(getClientIp({ ip: '', socket: { remoteAddress: '10.0.0.1' } } as never)).toBe(
      '10.0.0.1'
    );
    expect(getClientIp({ ip: '', socket: {} } as never)).toBe('unknown');
  });
});
