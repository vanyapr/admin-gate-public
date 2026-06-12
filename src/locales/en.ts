import type { Messages } from '../i18n';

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
