import nodemailer from 'nodemailer';
import type { AppConfig } from './config';
import { getMessages } from './i18n';

/**
 * Minimal mail-delivery contract used by the app.
 *
 * The Express layer only needs to send one code to one address. Keeping the
 * contract this small avoids leaking Nodemailer details into request handlers
 * and lets tests inject a fake mailer that never touches the network.
 */
export type Mailer = {
  sendCode(email: string, code: string): Promise<void>;
};

/**
 * Build the production SMTP-backed mailer.
 *
 * Nodemailer is used because SMTP is boring infrastructure and should be
 * handled by a battle-tested library, not reimplemented here. The transporter
 * is created once at startup from validated config; each call only sends a
 * small localized plaintext message with the one-time code.
 */
export const createMailer = (config: AppConfig): Mailer => {
  const t = getMessages(config.locale);

  /**
   * The transport is intentionally generic SMTP. This keeps Admin Gate usable
   * with Gmail, Google Workspace, hosted mailboxes, and transactional providers
   * without adding provider-specific SDKs or OAuth flows to the runtime.
   */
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
    /**
     * Send the actual one-time code email.
     *
     * The caller already checked the allowlist and generated the code, so this
     * method performs only delivery. It lets Nodemailer throw on SMTP failures;
     * the route handler catches that error, deletes the pending code, and
     * returns a controlled 500 to the browser.
     */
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
