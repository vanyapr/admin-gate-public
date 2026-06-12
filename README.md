# Admin Gate

[Русская версия](README.ru.md)

Minimal email-code gate for admin panels behind nginx.

## Problem

Many small and medium projects leave `/admin`, CMS login pages, or internal panels available on the public internet. Even with strong passwords, that creates a cheap target for automated brute-force attempts, credential stuffing, noisy bot traffic, and extra load on the real admin backend.

Admin Gate adds a small authentication layer in front of the public admin path, without changing the protected application itself.

It is meant to cover the same practical need as a Cloudflare-style DMZ or access layer for web applications: keep sensitive admin URLs away from anonymous public traffic. The difference is that Admin Gate is self-hosted and nginx-native, so it fits projects where Cloudflare is not acceptable because of infrastructure policy, compliance, cost, traffic routing, or simple preference.

## How It Works

Admin Gate provides two-factor authentication through email:

1. Nginx sends unauthenticated `/admin` requests to `/admin-gate`.
2. The user enters an email address.
3. Admin Gate checks the email against `ADMIN_GATE_EMAIL_WHITELIST`.
4. Admin Gate sends a one-time code to that email address.
5. After the correct code is entered, Admin Gate writes an HTTP-only JWT cookie.
6. Nginx protects `/admin` with `auth_request` and asks Admin Gate whether the cookie is valid.

The protected admin app only receives traffic after this email-code check passes.

## Status

This repository is prepared to be public:

- secrets are read from environment variables
- nginx does not contain shared secrets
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
ADMIN_GATE_JWT_SECRET=change-me-to-a-long-random-string
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=mailer@example.com
SMTP_PASS=change-me
SMTP_FROM="Admin Gate <mailer@example.com>"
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
ADMIN_PATH=/admin
```

`ADMIN_GATE_LOCALE` controls the application UI and email text. Supported values are `en` and `ru`.

Application texts are stored in locale files:

- `src/locales/en.ts`
- `src/locales/ru.ts`

Choose the active language through `ADMIN_GATE_LOCALE`; no code changes are needed for deployment.

Public screen copy is intentionally neutral. It should tell an allowed user what to do, but it should not explain the protected product, admin URL, or security scheme to a stranger. Keep implementation details in documentation, not on the public gate screen.

The gate screen keeps its minimal CSS inline, so it does not expose an extra public asset URL that hints at the protection layer.

## Local Run

```bash
npm install
npm run dev
```

Open `http://localhost:3003/admin-gate`.

## Production Build

```bash
npm ci
npm run build
npm start
```

## Nginx

Install the include from `nginx/admin-gate.conf` and add it inside the target `server` block:

```nginx
upstream admin_gate {
    server 127.0.0.1:3003;
}

upstream admin_backend {
    server 127.0.0.1:8080;
}

server {
    server_name example.com;

    include /etc/nginx/includes/admin_gate.conf;
}
```

The include protects `/admin` and proxies `/admin-gate` to this service.

You can attach the include to one specific domain, as shown above, or to a wider/default `server` block when the same admin protection should apply across the whole nginx virtual host.

## Ansible

Minimal nginx installation:

```bash
ansible-playbook -i inventory.ini ansible/admin-gate-nginx.yml \
  -e admin_gate_server_name=example.com \
  -e admin_gate_upstream=http://127.0.0.1:3003 \
  -e admin_backend_upstream=http://127.0.0.1:8080
```

The playbook installs only the nginx include and reloads nginx after validation.

## Docker

Build and run:

```bash
docker build -t admin-gate .
docker run --rm -p 3003:3003 --env-file .env admin-gate
```

## Checks

```bash
npm run typecheck
npm test
```
