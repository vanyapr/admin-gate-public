import type { Messages } from '../i18n';

export const messages: Messages = {
  gateTitle: 'Confirm admin access',
  emailPlaceholder: 'email@example.com',
  requestCodeButton: 'Get code',
  sendingButton: 'Sending...',
  codeSentTitle: (email) => `Code sent to ${email}`,
  codePlaceholder: 'Enter code',
  verifyCodeButton: 'Confirm',
  redirectTitle: 'Redirecting to the admin login',
  emailSubject: 'Admin access code',
  emailText: (code) => `Your admin access code: ${code}`
};
