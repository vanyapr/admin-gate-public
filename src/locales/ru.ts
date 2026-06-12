import type { Messages } from '../i18n';

/**
 * Russian public UI and email copy.
 *
 * The wording mirrors the English locale but stays neutral for the same
 * security reason: a stranger should not learn what product or admin route sits
 * behind the gate. The Messages type keeps this locale structurally identical
 * to English and prevents accidental omissions during edits.
 */
export const messages: Messages = {
  pageTitle: 'Проверка доступа',
  gateTitle: 'Проверка доступа',
  gateDescription: 'Укажите email адрес.',
  emailLabel: 'Email',
  emailPlaceholder: 'email@example.com',
  requestCodeButton: 'Продолжить',
  sendingButton: 'Отправляется...',
  codeSentTitle: (email) => `Код отправлен на ${email}`,
  codeDescription: 'Введите код из письма.',
  codeLabel: 'Код',
  codePlaceholder: 'Введите код',
  verifyCodeButton: 'Продолжить',
  redirectTitle: 'Доступ подтвержден',
  redirectDescription: 'Переадресация...',
  emailSubject: 'Код доступа',
  emailText: (code) => `Ваш код доступа: ${code}`
};
