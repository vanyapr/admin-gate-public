import type { Messages } from '../i18n';

/**
 * English public UI and email copy.
 *
 * Text is intentionally neutral: it tells an allowed user what to do without
 * naming the protected product, admin path, or security architecture. The
 * object is typed as Messages so English remains the reference shape for every
 * other locale and missing strings fail at compile time.
 */
export const messages: Messages = {
  pageTitle: 'Access check',
  gateTitle: 'Access check',
  gateDescription: 'Enter your email address.',
  emailLabel: 'Email',
  emailPlaceholder: 'email@example.com',
  requestCodeButton: 'Continue',
  sendingButton: 'Sending...',
  codeSentTitle: (email) => `Code sent to ${email}`,
  codeDescription: 'Enter the code from your email.',
  codeLabel: 'Code',
  codePlaceholder: 'Enter code',
  verifyCodeButton: 'Continue',
  redirectTitle: 'Access confirmed',
  redirectDescription: 'Redirecting...',
  emailSubject: 'Access code',
  emailText: (code) => `Your access code: ${code}`
};
