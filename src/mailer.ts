import nodemailer from 'nodemailer';
import type { AppConfig } from './config';

export type Mailer = {
  sendCode(email: string, code: string): Promise<void>;
};

export const createMailer = (config: AppConfig): Mailer => {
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
        subject: 'Admin access code',
        text: `Your admin access code: ${code}`
      });
    }
  };
};
