# Admin Gate

Links:

- [Русская версия](README.ru.md)
- [Installation](docs/installation.md)
- [Application documentation](docs/application.md)
- [Production checklist](docs/production-checklist.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Roadmap](ROADMAP.md)
- [License](LICENSE)

Minimal email-code gate for protected web routes behind nginx.

![Neutral Admin Gate screen](docs/assets/admin-gate-screen.png)

## Problem

Many small and medium projects leave admin routes, CMS login pages, or internal panels available on the public internet. Even with strong passwords, that creates a cheap target for automated brute-force attempts, credential stuffing, noisy bot traffic, and extra load on the real backend.

Admin Gate adds a small authentication layer in front of configurable protected route prefixes, without changing the protected site or application itself.

It is meant to cover the same practical need as a Cloudflare-style DMZ or access layer for web applications: keep sensitive admin URLs away from anonymous public traffic. The difference is that Admin Gate is self-hosted and nginx-native, so it fits projects where Cloudflare is not acceptable because of infrastructure policy, compliance, cost, traffic routing, or simple preference.

## How It Works

Admin Gate provides two-factor authentication through email:

1. Nginx intercepts requests for the protected route prefix, for example `/admin` or `/makaroshki`, and checks whether the browser already has a valid gate cookie.
2. The user enters an email address.
3. Admin Gate checks the email against `ADMIN_GATE_EMAIL_WHITELIST`.
4. Admin Gate sends a one-time code to that email address.
5. After the correct code is entered, Admin Gate writes an HTTP-only cookie with an opaque session token.
6. The browser returns to the originally requested protected path.
7. Nginx checks the cookie locally through `$cookie_admin_gate_session` and a `map`. If it is valid, nginx continues the normal configured handler for that route.

The original site route receives traffic only after this email-code check passes. In nginx terms, Admin Gate is a guard in front of the configured route prefix; after the cookie is valid, nginx continues to the next configured upstream, PHP handler, static handler, or existing site chain. Admin Gate does not have to proxy the protected application itself.

## Features

- Protects one or more nginx route prefixes such as `/admin`, `/cms`, or `/makaroshki`.
- Returns the browser to the originally requested protected path after successful email-code verification.
- Keeps the protected site unchanged: Admin Gate issues the gate cookie, while nginx checks it locally and decides whether to allow the request through.
- Rate-limits email-code requests and code verification at nginx before traffic reaches Node.js.
- Supports English and Russian UI/email text through locale files.

## What It Is

Admin Gate is:

- a cheap, straightforward 2FA layer in front of sensitive web routes
- a pragmatic answer to brute-force pressure on public admin/CMS/internal URLs
- a self-hosted alternative to a Cloudflare-style access/DMZ layer when Cloudflare is not a fit
- a real product-shaped tool that already solves a narrow production problem
- a small nginx + Docker + email-code integration that a small team can understand, deploy, and debug without enterprise ceremony

## What It Is Not

Admin Gate is not:

- a replacement for authentication inside the protected application
- a replacement for strong passwords, user roles, sessions, audit logs, or permission checks
- a military-grade security system
- a WAF, DDoS protection service, SIEM, IDS/IPS, bot-management platform, or vulnerability scanner
- a guarantee that the protected application is secure after the gate is passed
- a good fit for high-compliance environments without additional review, logging, monitoring, and operational controls

The intended model is blunt and practical: block anonymous public traffic before it reaches a sensitive route, require an allowed email plus one-time code, and keep the original application unchanged.

## Status

This repository is prepared to be public:

- secrets are read from environment variables
- nginx contains only the opaque session token needed for local cookie checks
- nginx rate limits the email-code request and code verification endpoints before traffic reaches Node.js
- TypeScript build is used for production
- tests run with coverage
- Docker and Ansible deployment paths are included
- documentation, application UI, and email text support English and Russian

Before making an old private repository public, rotate every secret that was ever committed and clean or recreate git history. Removing secrets from the latest commit is not enough.

## Configuration

Copy `.env.example` and fill real values:

```bash
cp .env.example .env
```

Required variables:

```bash
ADMIN_GATE_SESSION_TOKEN=change_me_to_a_random_base64url_or_hex_value_32_chars_min
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=mailer@example.com
SMTP_PASS=change-me
SMTP_FROM="Access <mailer@example.com>"
```

Optional variables:

```bash
PORT=3003
ADMIN_GATE_LOCALE=en
ADMIN_GATE_BASE_PATH=/admin-gate
ADMIN_GATE_COOKIE_NAME=admin_gate_session
ADMIN_GATE_COOKIE_MAX_AGE_SECONDS=86400
ADMIN_GATE_CODE_TTL_SECONDS=300
ADMIN_GATE_ATTEMPT_WINDOW_SECONDS=600
ADMIN_GATE_ATTEMPT_LIMIT=10
ADMIN_PATHS=/admin,/makaroshki
```

`ADMIN_PATHS` is a comma-separated list of protected nginx-style prefixes. It can contain `/admin`, `/makaroshki`, `/cms`, or any other prefixes that nginx should protect. Prefix matching is intentionally raw: `/wp-admin` also covers `/wp-admin.jpg`, because nginx `location ^~ /wp-admin` works the same way. `ADMIN_PATH=/admin` is still supported for older single-path deployments.

`ADMIN_GATE_SESSION_TOKEN` is the value nginx accepts in the successful gate cookie. Generate it with a random base64url or hex value at least 32 characters long. Rotating this value invalidates existing gate sessions.

Yes, this token is rendered into nginx config and should be treated as a secret. That is the deliberate tradeoff: nginx can validate protected requests with a local string comparison instead of making a request to the Admin Gate container on every admin page load.

WordPress example:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

Protect both paths. `/wp-admin` covers the dashboard area, while `/wp-login.php` covers the direct login endpoint.

## Allowed Emails

`ADMIN_GATE_EMAIL_WHITELIST` is the full list of email addresses that may request a one-time code:

```bash
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
```

To add an allowed user, append the email to the comma-separated list and restart or redeploy the Admin Gate container. To remove access, delete the email from the list and restart or redeploy the container. The application normalizes email addresses by trimming spaces and lowercasing them at startup.

The request flow is deliberately cheap-first:

1. nginx rate-limits requests to `/admin-gate/request-code`.
2. Admin Gate normalizes the submitted email.
3. Admin Gate checks whether the email is in `ADMIN_GATE_EMAIL_WHITELIST`.
4. Only then does it generate a code, store it, and call SMTP.

Unknown emails never trigger mail delivery or code generation. Combined with nginx rate limits, this makes the public gate hard to abuse cheaply: noisy strangers hit cheap checks, not expensive mailer work.

## SMTP Transport

Admin Gate does not require running your own mail server. It is usually easier to use an existing SMTP transport: a hosted mailbox, a transactional email provider, or a Gmail/Google Workspace mailbox.

Gmail example:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-digit-app-password
SMTP_FROM="Access <your-address@gmail.com>"
```

Google documents `smtp.gmail.com`, SSL port `465`, TLS port `587`, and app-password authentication for apps. For Gmail accounts, create an app password instead of using the regular account password; Google app passwords require 2-Step Verification. See Google's docs: [Send email from an app](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app) and [Sign in with app passwords](https://support.google.com/accounts/answer/185833).

`ADMIN_GATE_LOCALE` controls the application UI and email text. Supported values are `en` and `ru`.

Application texts are stored in locale files:

- `src/locales/en.ts`
- `src/locales/ru.ts`

Choose the active language through `ADMIN_GATE_LOCALE`; no code changes are needed for deployment.

Public screen copy is intentionally neutral. It should tell an allowed user what to do, but it should not explain the protected product, admin URL, or security scheme to a stranger. Keep implementation details in documentation, not on the public gate screen.

The gate screen keeps its minimal CSS inline, so it does not expose an extra public asset URL that hints at the protection layer.

## Local Run

Use Node.js `22.12` or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3003/admin-gate`.

## Checks

```bash
npm run typecheck
npm test
```

## License

`0BSD`. Use it, copy it, modify it, deploy it.
