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

/**
 * Runtime dependencies for the Express application.
 *
 * The app receives config and mailer explicitly instead of importing process
 * state or creating SMTP clients inside handlers. The expected result is a
 * small production app that is also easy to unit test: tests can pass a fake
 * mailer, a deterministic clock, and a deterministic code generator.
 */
export type AppDependencies = {
  config: AppConfig;
  mailer: Mailer;
  now?: () => number;
  generateCode?: () => string;
};

/**
 * Short-lived in-memory stores.
 *
 * Codes are keyed by normalized email because every allowed mailbox should have
 * at most one active code at a time. Attempts are keyed by client IP because
 * the limiter is intentionally coarse and cheap. This avoids Redis or a
 * database for the default single-container deployment. The expected tradeoff
 * is simple operations over horizontal scaling: restarting the container clears
 * pending codes, which is acceptable for an email-code gate.
 */
const codes = new Map<string, CodeRecord>();
const attempts = new Map<string, number[]>();
const returnToCookieName = 'return_to';

/**
 * Resolve the client IP used by the app-level limiter.
 *
 * Express populates req.ip and respects trusted proxy headers because the app
 * enables `trust proxy` below. The socket fallback keeps local/direct requests
 * working in tests or non-nginx development runs. Returning `unknown` is better
 * than throwing because the limiter should fail closed-ish by grouping unknown
 * clients together rather than breaking the whole request flow.
 */
export const getClientIp = (req: Request): string => req.ip || req.socket.remoteAddress || 'unknown';

/**
 * Record an attempt and tell the caller whether this IP crossed the limit.
 *
 * The function first removes timestamps outside the configured window, then
 * records the current attempt, then checks the count. Counting the attempt that
 * crosses the threshold is deliberate: every noisy hit should contribute to the
 * limiter state. This is not a perfect anti-abuse system; it is a cheap second
 * brake behind nginx rate limits.
 */
const isRateLimited = (ip: string, config: AppConfig, now: number): boolean => {
  const recent = (attempts.get(ip) || []).filter((ts) => now - ts < config.attemptWindowMs);
  recent.push(now);
  attempts.set(ip, recent);

  return recent.length > config.attemptLimit;
};

/**
 * Create the successful gate-session cookie value.
 *
 * JWT is used here so nginx can keep asking this small app whether the cookie
 * is valid, while the app does not need a session database. The email is stored
 * in the token for audit/debug usefulness, the subject mirrors it, and the JWT
 * expiry is aligned with the cookie max age so the browser and server agree on
 * when the gate session should stop working.
 */
const signSession = (email: string, config: AppConfig): string =>
  jwt.sign({ email }, config.jwtSecret, {
    subject: email,
    expiresIn: Math.floor(config.cookieMaxAgeMs / 1000)
  });

/**
 * Validate a candidate session cookie.
 *
 * nginx only needs a binary answer from `/check`: valid session or no valid
 * session. Non-string values are rejected before JWT parsing because cookies
 * can be absent or malformed. JWT errors are intentionally swallowed and mapped
 * to `false`; invalid client input should not produce noisy 500 responses.
 */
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

/**
 * Normalize a query value to one usable string.
 *
 * Express query parsing can produce a string, an array, or another value shape
 * depending on repeated parameters. For `return_to`, only one value should win.
 * Choosing the first value keeps behavior deterministic and avoids complicated
 * merge rules for an input that must remain boring and local.
 */
const firstQueryValue = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
};

/**
 * Check whether a post-login redirect target is safe for this deployment.
 *
 * The target must be a local absolute path, must not be protocol-relative
 * (`//evil.example`), and must point into one of the configured protected route
 * prefixes. The match is intentionally a raw nginx-style prefix match, not a
 * route-segment match: `/wp-admin` also allows `/wp-admin.jpg`. That keeps the
 * application decision aligned with `location ^~ /wp-admin`, where nginx also
 * treats the configured value as a prefix. This prevents open redirects and
 * also prevents the gate from being used as a generic redirector to public site
 * pages that do not need protection.
 */
const isAllowedReturnTo = (value: string, config: AppConfig): boolean =>
  value.startsWith('/') &&
  !value.startsWith('//') &&
  config.adminPaths.some((adminPath) => value.startsWith(adminPath));

/**
 * Pick the redirect destination for the end of the email-code flow.
 *
 * Normal users should land back on the exact protected URL that triggered the
 * gate. Manual visits to the gate, missing query params, or unsafe values fall
 * back to the first configured protected path. That fallback keeps the flow
 * usable without accepting external or unrelated redirect targets.
 */
const getSafeReturnTo = (value: unknown, config: AppConfig): string => {
  const returnTo = firstQueryValue(value);
  if (!returnTo || !isAllowedReturnTo(returnTo, config)) {
    return config.adminPath;
  }
  return returnTo;
};

/**
 * Test-only cleanup for process-level stores.
 *
 * The app keeps pending codes and attempt timestamps in module-level maps, so a
 * single test process would otherwise leak state between cases. Production code
 * should not call this; a real deployment clears the stores by restarting the
 * process, which is fine because pending email codes are disposable.
 */
export const resetStoresForTests = (): void => {
  codes.clear();
  attempts.clear();
};

/**
 * Final Express error handler.
 *
 * The handler logs the real error for operators and returns a plain generic
 * 500 to the browser. A branded or verbose error page would leak unnecessary
 * implementation detail on a public gate endpoint, so the expected result is a
 * boring response and useful server-side logs.
 */
export const handleExpressError = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  console.error('Express error:', err);
  res.status(500).send('Internal server error');
};

/**
 * Build the Express application.
 *
 * The function wires middleware, routes, and views without opening a TCP port.
 * That split keeps `server.ts` tiny and makes this file easy to test through
 * Supertest. The defaults use real time and cryptographic six-digit codes in
 * production, while tests can inject deterministic replacements.
 */
export const createApp = ({
  config,
  mailer,
  now = Date.now,
  generateCode = () => crypto.randomInt(100000, 1000000).toString()
}: AppDependencies) => {
  const app = express();
  const t = getMessages(config.locale);

  /**
   * Trust nginx proxy headers so req.ip and req.secure describe the public
   * request rather than only the local Docker/nginx hop. This is needed for
   * correct rate-limiting keys and for setting Secure cookies on HTTPS sites.
   */
  app.set('trust proxy', true);
  app.set('view engine', 'ejs');
  app.set('views', path.join(process.cwd(), 'views'));

  /**
   * The gate accepts small HTML form posts and reads cookies created during the
   * flow. Responses are marked no-store because gate pages, redirect pages, and
   * one-time-code states should not be cached by browsers or proxies.
   */
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use((_, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  /**
   * Start or restart the gate flow.
   *
   * Old temporary cookies are cleared so stale partial attempts do not affect a
   * new login. The safe `return_to` value is stored in an HTTP-only cookie scoped
   * to the gate path: it survives the email/code form steps but is not sent to
   * the protected application. The rendered screen stays neutral and does not
   * name the product or admin route.
   */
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

  /**
   * Accept an email address and send a one-time code only after cheap checks.
   *
   * The order matters: validate body shape, apply the in-process IP limiter,
   * normalize the email, check the allowlist, and only then generate/store/send
   * a code. Unknown emails therefore do not trigger SMTP work. If SMTP fails,
   * the stored code is deleted so the user cannot verify a code that was never
   * actually delivered.
   */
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

  /**
   * Render the code-entry screen only for an active email flow.
   *
   * The email comes from the HTTP-only `current_email` cookie, not from a hidden
   * form field. That keeps the verification step tied to server-controlled flow
   * state. If the cookie is missing, the user is sent back to the first screen
   * to start over cleanly.
   */
  app.get(`${config.basePath}/enter-code`, (req, res) => {
    const email = req.cookies.current_email;
    if (typeof email !== 'string') {
      return res.redirect(config.basePath);
    }

    return res.render('enter-code', { basePath: config.basePath, email, locale: config.locale, t });
  });

  /**
   * Verify the submitted one-time code and create the gate session.
   *
   * The handler checks request shape and rate limits before reading the code
   * store. A code is valid only when it exists, has not expired, and exactly
   * matches the trimmed user input. On success, the one-time code and temporary
   * email cookie are removed, then a signed HTTP-only session cookie is scoped
   * to the protected route path (or `/` for multiple protected paths).
   */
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

  /**
   * Internal nginx auth_request endpoint.
   *
   * nginx calls this route for protected requests and only cares about the
   * status code. `204` means the cookie is valid and nginx may continue to the
   * protected route handler. `401` means nginx should apply its configured
   * `error_page` redirect to the gate screen.
   */
  app.get(`${config.basePath}/check`, (req, res) => {
    if (!hasValidSession(req.cookies[config.cookieName], config)) {
      return res.sendStatus(401);
    }

    return res.sendStatus(204);
  });

  /**
   * Final browser redirect after successful verification.
   *
   * The route revalidates the stored `return_to` cookie instead of trusting it
   * blindly. That gives the user the expected return to `/admin/...` or another
   * protected prefix, while still falling back safely if the cookie is missing
   * or tampered with. The cookie is cleared immediately because it is only flow
   * state, not session state.
   */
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

  /**
   * Keep unknown routes intentionally plain.
   *
   * The gate has a tiny public surface. Returning a generic 404 avoids exposing
   * route inventory or rendering unnecessary branded error pages for scanners.
   */
  app.use((_, res) => {
    res.status(404).send('Not found');
  });

  app.use(handleExpressError);

  return app;
};
