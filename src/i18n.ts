import type { AppConfig } from './config';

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

const messages: Record<AppConfig['locale'], Messages> = {
  en: {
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
  },
  ru: {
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
  }
};

export const getMessages = (locale: AppConfig['locale']): Messages => messages[locale];
