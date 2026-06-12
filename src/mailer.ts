import nodemailer from 'nodemailer';
import type { AppConfig } from './config';
import { getMessages } from './i18n';

export type Mailer = {
  sendCode(email: string, code: string): Promise<void>;
};

export const createMailer = (config: AppConfig): Mailer => {
  const t = getMessages(config.locale);
  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass
    }
  });

  return {
    async sendCode(email, code) {
      await transporter.sendMail({
        from: config.smtp.from,
        to: email,
        subject: t.emailSubject,
        text: t.emailText(code)
      });
    }
  };
};
