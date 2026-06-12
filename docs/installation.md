# Installation

Links:

- [Русская версия](installation.ru.md)
- [README](../README.md)
- [Application documentation](application.md)
- [Production checklist](production-checklist.md)

Admin Gate can be installed in two practical ways:

- with Ansible: recommended for repeatable server deployment
- manually: useful for first checks, small servers, or custom deployment flows

Both options run Admin Gate as a Docker container on `127.0.0.1:3003` and connect nginx through include files.

Local development and manual Node.js runs require Node.js `22.12` or newer. Docker builds use the `node:22-alpine` image.

## Required Settings

Admin Gate needs these values:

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

You do not need a dedicated mail server. Use any SMTP transport you already trust: a hosted mailbox, a transactional provider, or Gmail/Google Workspace.

Gmail example:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-digit-app-password
SMTP_FROM="Access <your-address@gmail.com>"
```

Google documents `smtp.gmail.com`, SSL port `465`, TLS port `587`, and app-password authentication for apps. Gmail app passwords require 2-Step Verification. Use an app password here, not the normal mailbox password. Official Google docs: [Send email from an app](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app) and [Sign in with app passwords](https://support.google.com/accounts/answer/185833).

The protected route prefixes are configurable:

```bash
ADMIN_PATHS=/admin,/makaroshki
```

It can contain `/admin`, `/makaroshki`, `/cms`, or any other nginx-style prefixes nginx should protect. Prefix matching is intentionally raw: `/wp-admin` also covers `/wp-admin.jpg`, matching nginx `location ^~ /wp-admin`. For older single-path deployments, `ADMIN_PATH=/admin` is still supported.

WordPress usually needs both admin paths protected:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

`/wp-admin` protects the dashboard area. `/wp-login.php` protects the direct login endpoint that many bots hit first.

If the public WordPress frontend depends on `/wp-admin/admin-ajax.php`, add an explicit nginx exception for that endpoint before the Admin Gate protected include, or route that endpoint through your normal WordPress handler deliberately.

## Option 1: Ansible

Ansible copies the current checkout to the server, writes an env file, builds the Docker image, runs the container, installs the nginx include files, validates nginx, and reloads nginx.

The recommended setup is to copy the example inventory and variables file, then edit the copied files locally:

```bash
cp ansible/inventory.example.ini ansible/inventory.ini
mkdir -p ansible/group_vars
cp ansible/group_vars/admin_gate.example.yml ansible/group_vars/admin_gate.yml
```

Edit:

- `ansible/inventory.ini`: server hostname/IP and SSH user
- `ansible/group_vars/admin_gate.yml`: Admin Gate settings, allowed emails, SMTP credentials, protected paths, and optional turnkey upstream

`ansible/inventory.ini` and `ansible/group_vars/admin_gate.yml` are ignored by git. This gives a simple "fill the file and deploy" workflow without putting secrets into shell history.

Run the playbook:

```bash
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml
```

For a public repository, do not commit real `group_vars` files. If you need to store deploy settings in git, encrypt the real variables file:

```bash
ansible-vault encrypt ansible/group_vars/admin_gate.yml
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml --ask-vault-pass
```

Because the real file is ignored by default, intentionally tracking an encrypted file requires an explicit `git add -f ansible/group_vars/admin_gate.yml`. Do this only after encryption.

One-off extra vars still work, but they are less convenient and can leak into shell history.

Alternative one-off command:

```bash
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml \
  -e admin_gate_session_token='change_me_to_a_random_base64url_or_hex_value_32_chars_min' \
  -e admin_gate_email_whitelist='owner@example.com,admin@example.com' \
  -e admin_gate_smtp_host='smtp.example.com' \
  -e admin_gate_smtp_port='465' \
  -e admin_gate_smtp_secure='true' \
  -e admin_gate_smtp_user='mailer@example.com' \
  -e admin_gate_smtp_pass='change-me' \
  -e 'admin_gate_smtp_from=Access <mailer@example.com>' \
  -e 'admin_gate_protected_paths=["/admin","/makaroshki"]'
```

Useful variables:

```yaml
admin_gate_deploy_dir: /opt/admin-gate
admin_gate_container_name: admin-gate
admin_gate_image_name: admin-gate:local
admin_gate_host: 127.0.0.1
admin_gate_port: 3003
admin_gate_base_path: /admin-gate
admin_gate_protected_paths:
  - /admin
  - /makaroshki
admin_gate_email_whitelist:
  - owner@example.com
  - admin@example.com
admin_gate_session_token: change_me_to_a_random_base64url_or_hex_value_32_chars_min
admin_gate_render_protected_locations: true
admin_backend_upstream: http://127.0.0.1:8080
admin_gate_include_path: /etc/nginx/includes/admin_gate.conf
admin_gate_auth_snippet_path: /etc/nginx/includes/admin_gate_auth.conf
admin_gate_limits_include_path: /etc/nginx/conf.d/admin_gate_limits.conf
admin_gate_email_limit_rate: 2r/m
admin_gate_email_limit_burst: 3
admin_gate_verify_limit_rate: 10r/m
admin_gate_verify_limit_burst: 5
admin_gate_install_docker: true
```

WordPress Ansible example:

```yaml
admin_gate_protected_paths:
  - /wp-admin
  - /wp-login.php
```

The email-code request endpoint and code verification endpoint are rate-limited at nginx before traffic reaches Node.js. `admin_gate_email_limit_rate` protects `/admin-gate/request-code`; `admin_gate_verify_limit_rate` protects `/admin-gate/verify-code`.

Generate `admin_gate_session_token` once per deployment:

```bash
openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
```

The token is rendered into the nginx `http` context as a `map` from the configured cookie value to `$admin_gate_has_session`. That makes protected requests cheap: nginx checks the cookie locally and does not call the Docker container after login succeeds.

This means the session token is present in nginx config. Treat `/etc/nginx/conf.d/admin_gate_limits.conf` as a secret-bearing config file: keep normal root-only server access, do not paste it into public tickets, and rotate `admin_gate_session_token` if it leaks. The payoff is the hot path: protected requests cost nginx one cookie lookup and one string comparison.

`admin_gate_include_path` installs the public gate locations, the internal `/_admin_gate_auth` endpoint, and a turnkey protected `location` block for each `admin_gate_protected_paths` entry.

Set `admin_gate_render_protected_locations: false` when you already have nginx `location` blocks for protected routes. In that mode, the playbook still installs the gate UI locations and `/_admin_gate_auth`, but it does not generate competing protected `location` blocks.

`admin_gate_auth_snippet_path` installs a tiny auth-only snippet:

```nginx
if ($admin_gate_has_session = 0) {
    return 302 /admin-gate?return_to=$uri;
}
```

Use this snippet inside an existing nginx `location` when you want nginx to check the gate cookie and then continue the normal route handler:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    # Existing WordPress/PHP/static/proxy handling stays here.
}
```

This is the core integration model: Admin Gate issues the cookie after email-code verification, nginx checks that cookie locally, and nginx decides what happens next. For this mode, set `admin_gate_render_protected_locations: false` in Ansible.

`admin_backend_upstream` is only for the turnkey protected `location` blocks rendered into `admin_gate_include_path`. It is useful when a simple HTTP upstream should serve the protected route after the gate cookie is valid. If you include `admin_gate_auth.conf` inside your existing locations, keep your existing `proxy_pass`, `fastcgi_pass`, `try_files`, or other handler there instead.

### Managing allowed emails with Ansible

Set `admin_gate_email_whitelist` as either a comma-separated string or a YAML list:

```yaml
admin_gate_email_whitelist:
  - owner@example.com
  - admin@example.com
```

To add access, add an email to the list and run the playbook again. To remove access, delete the email and run the playbook again. The playbook rewrites the container `.env`, rebuilds the image, replaces the container, validates nginx, and reloads nginx when needed.

After the playbook finishes, check:

```bash
docker ps --filter name=admin-gate
curl -I http://127.0.0.1:3003/admin-gate
nginx -t
```

## Option 2: Manual Installation

Install Docker and nginx on the server first.

Create an application directory:

```bash
sudo mkdir -p /opt/admin-gate
sudo chown "$USER":"$USER" /opt/admin-gate
```

Copy the repository contents to `/opt/admin-gate`, then create `.env`:

```bash
cd /opt/admin-gate
cp .env.example .env
```

Edit `.env`:

```bash
PORT=3003
ADMIN_GATE_LOCALE=en
ADMIN_GATE_BASE_PATH=/admin-gate
ADMIN_PATHS=/admin,/makaroshki
ADMIN_GATE_SESSION_TOKEN=change_me_to_a_random_base64url_or_hex_value_32_chars_min
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
ADMIN_GATE_COOKIE_NAME=admin_gate_session
ADMIN_GATE_COOKIE_MAX_AGE_SECONDS=86400
ADMIN_GATE_CODE_TTL_SECONDS=300
ADMIN_GATE_ATTEMPT_WINDOW_SECONDS=600
ADMIN_GATE_ATTEMPT_LIMIT=10
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=mailer@example.com
SMTP_PASS=change-me
SMTP_FROM=Access <mailer@example.com>
```

Build and run the container:

```bash
docker build -t admin-gate:local .
docker rm -f admin-gate || true
docker run -d \
  --name admin-gate \
  --restart unless-stopped \
  --env-file /opt/admin-gate/.env \
  -p 127.0.0.1:3003:3003 \
  admin-gate:local
```

To add an allowed email manually later, append it to `ADMIN_GATE_EMAIL_WHITELIST`:

```bash
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com,new-user@example.com
```

To remove access, delete the address from that list. Then restart the container so the application reloads the environment:

```bash
docker rm -f admin-gate
docker run -d \
  --name admin-gate \
  --restart unless-stopped \
  --env-file /opt/admin-gate/.env \
  -p 127.0.0.1:3003:3003 \
  admin-gate:local
```

Admin Gate checks `ADMIN_GATE_EMAIL_WHITELIST` before generating a code, storing it, or calling SMTP. Together with nginx rate limits on `/admin-gate/request-code`, unknown emails are rejected through cheap checks before expensive mail delivery work starts.

Install the nginx includes:

```bash
sudo mkdir -p /etc/nginx/includes
sudo cp nginx/admin-gate-limits.conf /etc/nginx/conf.d/admin_gate_limits.conf
sudo cp nginx/admin-gate.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-limits.conf` must be loaded in the nginx `http` context because `limit_req_zone` and `map` are not valid inside a `server` block. Most distro nginx configs already include `/etc/nginx/conf.d/*.conf` from `http`. If yours does not, add that include there manually.

For manual installation, edit `/etc/nginx/conf.d/admin_gate_limits.conf` and replace `change_me_to_a_random_base64url_or_hex_value_32_chars_min` with the exact same `ADMIN_GATE_SESSION_TOKEN` value from `/opt/admin-gate/.env`. Nginx uses that value for local cookie checks. If you change `ADMIN_GATE_COOKIE_NAME`, also change `$cookie_admin_gate_session` in that map to the matching nginx cookie variable.

If you already have nginx locations for the protected routes, include the auth-only snippet inside those existing locations:

```bash
sudo cp nginx/admin-gate-base.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-base.conf` exposes the gate UI and internal auth endpoint but does not define protected `location` blocks, so it will not conflict with existing locations.

```nginx
location ^~ /admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    proxy_pass http://existing_admin_backend;
}
```

For PHP/WordPress, keep the existing PHP handling and add the snippet before it:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    try_files $uri $uri/ /index.php?$args;
}
```

If you prefer a turnkey HTTP upstream, duplicate the protected `location ^~ /admin` block in `/etc/nginx/includes/admin_gate.conf` and change each copy to the route prefix you need.

Add the include inside the target nginx `server` block:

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

Validate and reload nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Verification

Check the gate directly:

```bash
curl -I http://127.0.0.1:3003/admin-gate
```

Check the public route:

```bash
curl -I https://example.com/admin
```

Unauthenticated requests should redirect to `/admin-gate` with a path-only `return_to` value. For example, a request to `https://example.com/makaroshki/reports` redirects to `/admin-gate?return_to=/makaroshki/reports`; after the code is accepted, the browser goes back to `/makaroshki/reports`, and nginx lets that request continue through the existing protected route handler.

The default nginx snippets intentionally use `$uri`, not raw `$request_uri`, so query strings are not preserved. This avoids broken redirects when the original URL contains `&` and keeps the config simple. If exact query-string restoration matters for a deployment, implement a custom encoded redirect-state strategy before using raw `$request_uri`.
