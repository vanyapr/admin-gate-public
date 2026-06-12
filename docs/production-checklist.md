# Production Checklist

Links:

- [Русская версия](production-checklist.ru.md)
- [README](../README.md)
- [Installation](installation.md)
- [Security policy](../SECURITY.md)

Use this checklist before exposing Admin Gate on a public server.

## Secrets

- Generate a new `ADMIN_GATE_SESSION_TOKEN` with at least 32 base64url or hex characters.
- Keep the token out of git, screenshots, public logs, issue comments, and shell history.
- Use an SMTP app password or provider token, not a personal mailbox password.
- Store production values in `.env`, Ansible inventory variables, or Ansible Vault.
- Rotate any value that was ever committed or pasted into a public place.

## Nginx

- Include the rate-limit zones file at the nginx `http` level.
- Include the Admin Gate route snippet inside the correct `server` block.
- Protect every needed prefix, for example `/wp-admin` and `/wp-login.php` for WordPress.
- Add intentional exceptions before the protected include, for example `/wp-admin/admin-ajax.php` when a public WordPress frontend needs it.
- Run `nginx -t` before reload.
- Confirm nginx checks the cookie locally and does not call the container on every protected request.

## Application

- Set `ADMIN_GATE_EMAIL_WHITELIST` to the smallest useful list.
- Remove old emails and redeploy when access changes.
- Keep `ADMIN_GATE_LOCALE` explicit.
- Check the public gate screen does not expose the protected product, admin URL, or protection mechanism.
- Confirm successful login returns to the protected path.
- Confirm an unknown email does not trigger SMTP delivery.

## Docker

- Build the image from a clean checkout.
- Run the container with `--env-file` or equivalent secret injection.
- Bind the app to localhost behind nginx, for example `127.0.0.1:3003`.
- Check container logs after startup.
- Restart the container after changing allowlisted emails or secrets.

## Release

- Run `npm ci`.
- Run `npm run typecheck`.
- Run `npm test`.
- Run `npm run build`.
- Run `docker build -t admin-gate:local .`.
- Run a secret scan before publishing.
- Publish from a clean repository history if the old private repository ever contained secrets.
