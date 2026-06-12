import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import type { AppConfig } from './config';
import { getMessages } from './i18n';
import type { Mailer } from './mailer';

type CodeRecord = {
  code: string;
  expiresAt: number;
};

export type AppDependencies = {
  config: AppConfig;
  mailer: Mailer;
  now?: () => number;
  generateCode?: () => string;
};

const codes = new Map<string, CodeRecord>();
const attempts = new Map<string, number[]>();
const returnToCookieName = 'return_to';

export const getClientIp = (req: Request): string => req.ip || req.socket.remoteAddress || 'unknown';

const isRateLimited = (ip: string, config: AppConfig, now: number): boolean => {
  const recent = (attempts.get(ip) || []).filter((ts) => now - ts < config.attemptWindowMs);
  recent.push(now);
  attempts.set(ip, recent);

  return recent.length > config.attemptLimit;
};

const signSession = (email: string, config: AppConfig): string =>
  jwt.sign({ email }, config.jwtSecret, {
    subject: email,
    expiresIn: Math.floor(config.cookieMaxAgeMs / 1000)
  });

const hasValidSession = (token: unknown, config: AppConfig): boolean => {
  if (typeof token !== 'string') {
    return false;
  }

  try {
    jwt.verify(token, config.jwtSecret);
    return true;
  } catch {
    return false;
  }
};

const firstQueryValue = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
};

const isAllowedReturnTo = (value: string, config: AppConfig): boolean =>
  value.startsWith('/') &&
  !value.startsWith('//') &&
  config.adminPaths.some((adminPath) => value.startsWith(adminPath));

const getSafeReturnTo = (value: unknown, config: AppConfig): string => {
  const returnTo = firstQueryValue(value);
  if (!returnTo || !isAllowedReturnTo(returnTo, config)) {
    return config.adminPath;
  }
  return returnTo;
};

export const resetStoresForTests = (): void => {
  codes.clear();
  attempts.clear();
};

export const handleExpressError = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  console.error('Express error:', err);
  res.status(500).send('Internal server error');
};

export const createApp = ({
  config,
  mailer,
  now = Date.now,
  generateCode = () => crypto.randomInt(100000, 1000000).toString()
}: AppDependencies) => {
  const app = express();
  const t = getMessages(config.locale);
  app.set('trust proxy', true);
  app.set('view engine', 'ejs');
  app.set('views', path.join(process.cwd(), 'views'));

  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use((_, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get(config.basePath, (req, res) => {
    res.clearCookie('email_validated', { path: config.basePath });
    res.clearCookie('current_email', { path: config.basePath });
    res.cookie(returnToCookieName, getSafeReturnTo(req.query.return_to, config), {
      httpOnly: true,
      maxAge: config.codeTtlMs,
      path: config.basePath,
      sameSite: 'lax',
      secure: req.secure
    });
    res.render('gate', { basePath: config.basePath, locale: config.locale, t });
  });

  app.post(`${config.basePath}/request-code`, async (req, res) => {
    if (!req.body || typeof req.body.email !== 'string') {
      return res.status(400).send('Bad request');
    }

    const ip = getClientIp(req);
    if (isRateLimited(ip, config, now())) {
      return res.status(429).send('Too many attempts. Try again later.');
    }

    const email = req.body.email.trim().toLowerCase();
    if (!config.emailWhitelist.includes(email)) {
      return res.status(403).send('Access denied');
    }

    const code = generateCode();
    codes.set(email, { code, expiresAt: now() + config.codeTtlMs });

    try {
      await mailer.sendCode(email, code);
    } catch (error) {
      codes.delete(email);
      console.error('Failed to send admin access code:', error);
      return res.status(500).send('Failed to send access code.');
    }

    res.cookie('current_email', email, {
      httpOnly: true,
      maxAge: config.codeTtlMs,
      path: config.basePath,
      sameSite: 'lax',
      secure: req.secure
    });

    return res.redirect(`${config.basePath}/enter-code`);
  });

  app.get(`${config.basePath}/enter-code`, (req, res) => {
    const email = req.cookies.current_email;
    if (typeof email !== 'string') {
      return res.redirect(config.basePath);
    }

    return res.render('enter-code', { basePath: config.basePath, email, locale: config.locale, t });
  });

  app.post(`${config.basePath}/verify-code`, (req, res) => {
    const email = req.cookies.current_email;
    if (typeof email !== 'string' || !req.body || typeof req.body.code !== 'string') {
      return res.status(400).send('Bad request');
    }

    const ip = getClientIp(req);
    if (isRateLimited(ip, config, now())) {
      return res.status(429).send('Too many attempts. Try again later.');
    }

    const record = codes.get(email);
    if (!record || record.expiresAt < now() || record.code !== req.body.code.trim()) {
      return res.status(401).send('Invalid code');
    }

    codes.delete(email);
    res.clearCookie('current_email', { path: config.basePath });
    res.cookie(config.cookieName, signSession(email, config), {
      httpOnly: true,
      maxAge: config.cookieMaxAgeMs,
      path: config.adminCookiePath,
      sameSite: 'lax',
      secure: req.secure
    });

    return res.redirect(`${config.basePath}/redirect`);
  });

  app.get(`${config.basePath}/check`, (req, res) => {
    if (!hasValidSession(req.cookies[config.cookieName], config)) {
      return res.sendStatus(401);
    }

    return res.sendStatus(204);
  });

  app.get(`${config.basePath}/redirect`, (req, res) => {
    const returnTo =
      typeof req.cookies[returnToCookieName] === 'string' &&
      isAllowedReturnTo(req.cookies[returnToCookieName], config)
        ? req.cookies[returnToCookieName]
        : config.adminPath;

    res.clearCookie(returnToCookieName, { path: config.basePath });
    res.render('redirect', {
      basePath: config.basePath,
      locale: config.locale,
      returnTo,
      t
    });
  });

  app.use((_, res) => {
    res.status(404).send('Not found');
  });

  app.use(handleExpressError);

  return app;
};
