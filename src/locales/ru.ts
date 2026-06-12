import type { Messages } from '../i18n';

export const messages: Messages = {
  gateTitle: 'Подтвердите права доступа',
  emailPlaceholder: 'email@example.com',
  requestCodeButton: 'Получить код',
  sendingButton: 'Отправляется...',
  codeSentTitle: (email) => `Код отправлен на ${email}`,
  codePlaceholder: 'Введите код',
  verifyCodeButton: 'Подтвердить',
  redirectTitle: 'Сейчас вы будете перенаправлены на экран авторизации',
  emailSubject: 'Код доступа к админке',
  emailText: (code) => `Ваш код для входа: ${code}`
};
