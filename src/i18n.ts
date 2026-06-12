import type { AppConfig } from './config';
import { messages as en } from './locales/en';
import { messages as ru } from './locales/ru';

export type Messages = {
  gateTitle: string;
  emailPlaceholder: string;
  requestCodeButton: string;
  sendingButton: string;
  codeSentTitle: (email: string) => string;
  codePlaceholder: string;
  verifyCodeButton: string;
  redirectTitle: string;
  emailSubject: string;
  emailText: (code: string) => string;
};

const messages: Record<AppConfig['locale'], Messages> = { en, ru };

export const getMessages = (locale: AppConfig['locale']): Messages => messages[locale];
