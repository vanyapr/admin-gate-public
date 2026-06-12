# Admin Gate

[Русская версия](README.ru.md)

Minimal email-code gate for protected web routes behind nginx.

## Problem

Many small and medium projects leave admin routes, CMS login pages, or internal panels available on the public internet. Even with strong passwords, that creates a cheap target for automated brute-force attempts, credential stuffing, noisy bot traffic, and extra load on the real backend.

Admin Gate adds a small authentication layer in front of a configurable protected path, without changing the protected application itself.

It is meant to cover the same practical need as a Cloudflare-style DMZ or access layer for web applications: keep sensitive admin URLs away from anonymous public traffic. The difference is that Admin Gate is self-hosted and nginx-native, so it fits projects where Cloudflare is not acceptable because of infrastructure policy, compliance, cost, traffic routing, or simple preference.

## How It Works

Admin Gate provides two-factor authentication through email:

1. Nginx sends unauthenticated requests for the protected route prefix, for example `/admin` or `/makaroshki`, to `/admin-gate`.
2. The user enters an email address.
3. Admin Gate checks the email against `ADMIN_GATE_EMAIL_WHITELIST`.
4. Admin Gate sends a one-time code to that email address.
5. After the correct code is entered, Admin Gate writes an HTTP-only JWT cookie.
6. Nginx protects the configured path with `auth_request` and asks Admin Gate whether the cookie is valid.

The protected backend only receives traffic after this email-code check passes.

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

`ADMIN_PATH` is the protected route prefix. It can be `/admin`, `/makaroshki`, `/cms`, or any other path that nginx should protect.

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

The include protects the configured route prefix and proxies `/admin-gate` to this service. By default the protected prefix is `/admin`, but it can be changed to any prefix, for example `/makaroshki`.

When using the static `nginx/admin-gate.conf` file directly, edit its `location ^~ /admin` block to the route prefix you want to protect. The Ansible template uses `admin_gate_protected_path` for this.

You can attach the include to one specific domain, as shown above, or to a wider/default `server` block when the same admin protection should apply across the whole nginx virtual host.

## Ansible

Docker + nginx deployment:

```bash
ansible-playbook -i inventory.ini ansible/admin-gate-nginx.yml \
  -e admin_gate_jwt_secret='change-me-to-a-long-random-string' \
  -e admin_gate_email_whitelist='owner@example.com,admin@example.com' \
  -e admin_gate_smtp_host='smtp.example.com' \
  -e admin_gate_smtp_port='465' \
  -e admin_gate_smtp_secure='true' \
  -e admin_gate_smtp_user='mailer@example.com' \
  -e admin_gate_smtp_pass='change-me' \
  -e 'admin_gate_smtp_from=Access <mailer@example.com>' \
  -e admin_gate_protected_path='/makaroshki' \
  -e admin_backend_upstream='http://127.0.0.1:8080'
```

The playbook copies the current checkout to `/opt/admin-gate`, writes `/opt/admin-gate/.env`, builds a local Docker image, restarts the container on `127.0.0.1:3003`, installs the nginx include, validates nginx, and reloads nginx.

Use inventory variables or Ansible Vault for real secrets instead of passing them directly in shell history.

Useful deployment variables:

```yaml
admin_gate_deploy_dir: /opt/admin-gate
admin_gate_container_name: admin-gate
admin_gate_image_name: admin-gate:local
admin_gate_host: 127.0.0.1
admin_gate_port: 3003
admin_gate_email_whitelist:
  - owner@example.com
  - admin@example.com
admin_gate_protected_path: /makaroshki
admin_backend_upstream: http://127.0.0.1:8080
admin_gate_include_path: /etc/nginx/includes/admin_gate.conf
admin_gate_install_docker: true
```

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
