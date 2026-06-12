import type { Messages } from '../i18n';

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
