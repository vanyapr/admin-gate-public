import type { AppConfig } from './config';
import { messages as en } from './locales/en';
import { messages as ru } from './locales/ru';

/**
 * Complete set of user-facing strings used by the app and email sender.
 *
 * The type forces every locale file to provide the same keys. Function-valued
 * entries are used where a string needs runtime data, such as the selected
 * email address or generated code. This keeps localization file-based and
 * dependency-free while still catching missing copy at TypeScript compile time.
 */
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

/**
 * Locale registry.
 *
 * The key type is derived from AppConfig so adding a new supported locale means
 * updating config and this registry together. That is intentionally explicit:
 * public auth screens should not silently fall back to the wrong language.
 */
const messages: Record<AppConfig['locale'], Messages> = { en, ru };

/**
 * Return messages for the active locale.
 *
 * Config validation guarantees the locale key exists, so the lookup stays
 * simple and has no runtime fallback branch. The expected result is direct
 * access to localized copy in route handlers and mailer code.
 */
export const getMessages = (locale: AppConfig['locale']): Messages => messages[locale];
