import { describe, expect, it, vi } from 'vitest';
import { createMailer } from '../src/mailer';
import { testConfig } from './helpers';

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn()
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(() => ({ sendMail: mocks.sendMail }))
  }
}));

describe('createMailer', () => {
  it('sends access codes through nodemailer', async () => {
    mocks.sendMail.mockResolvedValue(undefined);
    const config = testConfig();
    const mailer = createMailer(config);

    await mailer.sendCode('owner@example.com', '123456');

    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: config.smtp.from,
      to: 'owner@example.com',
      subject: 'Admin access code',
      text: 'Your admin access code: 123456'
    });
  });

  it('sends Russian access code emails', async () => {
    mocks.sendMail.mockClear();
    mocks.sendMail.mockResolvedValue(undefined);
    const config = testConfig({ locale: 'ru' });
    const mailer = createMailer(config);

    await mailer.sendCode('owner@example.com', '123456');

    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: config.smtp.from,
      to: 'owner@example.com',
      subject: 'Код доступа к админке',
      text: 'Ваш код для входа: 123456'
    });
  });
});
