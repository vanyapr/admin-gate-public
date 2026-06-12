import type { AppConfig } from './config';
import { messages as en } from './locales/en';
import { messages as ru } from './locales/ru';

export type Messages = {
  pageTitle: string;
  gateTitle: string;
  gateDescription: string;
  emailLabel: string;
  emailPlaceholder: string;
  requestCodeButton: string;
  sendingButton: string;
  codeSentTitle: (email: string) => string;
  codeDescription: string;
  codeLabel: string;
  codePlaceholder: string;
  verifyCodeButton: string;
  redirectTitle: string;
  redirectDescription: string;
  emailSubject: string;
  emailText: (code: string) => string;
};

const messages: Record<AppConfig['locale'], Messages> = { en, ru };

export const getMessages = (locale: AppConfig['locale']): Messages => messages[locale];
