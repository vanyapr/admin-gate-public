import { describe, expect, it } from 'vitest';
import { getMessages } from '../src/i18n';

describe('getMessages', () => {
  it('returns English messages', () => {
    const t = getMessages('en');

    expect(t.codeSentTitle('owner@example.com')).toBe('Code sent to owner@example.com');
    expect(t.emailText('123456')).toBe('Your admin access code: 123456');
  });

  it('returns Russian messages', () => {
    const t = getMessages('ru');

    expect(t.codeSentTitle('owner@example.com')).toBe('Код отправлен на owner@example.com');
    expect(t.emailText('123456')).toBe('Ваш код для входа: 123456');
  });
});
