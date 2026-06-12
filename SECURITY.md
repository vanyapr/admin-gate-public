# Security Policy

Links:

- [Русская версия](SECURITY.ru.md)
- [README](README.md)
- [Contributing](CONTRIBUTING.md)

Admin Gate is security-sensitive software. Please report bypasses and secret leaks privately first.

## Supported Versions

Until the first stable release, only the current `main` branch is supported.

## Report a Vulnerability

Do not open a public issue for vulnerabilities that could help someone:

- bypass the gate
- forge or steal the session cookie
- abuse the email-code flow
- weaken the nginx integration
- expose SMTP credentials, session tokens, private hostnames, logs, or other secrets

Report the issue privately to the repository owner through GitHub private vulnerability reporting when it is enabled. If private reporting is not enabled yet, contact the maintainer directly before publishing details.

Include:

- affected version or commit
- deployment shape: Docker, Ansible, or manual
- nginx snippet shape if relevant
- clear reproduction steps
- expected impact
- logs or screenshots with secrets removed

## Scope

Admin Gate is an extra gate in front of protected web paths. It is not a replacement for the protected application's own authentication, authorization, audit logging, patching, or monitoring.

Valid security reports include issues in:

- email allowlist checks
- one-time-code verification
- session cookie issuance and validation
- return-path validation
- nginx snippets and rate limits
- Docker or Ansible deployment defaults
- documentation that could cause unsafe deployment

Out of scope:

- brute-force attempts that are already blocked by documented rate limits
- missing features that are documented as not provided
- vulnerabilities in a protected application behind Admin Gate
- social engineering against mailbox owners

## Handling Secrets

Never attach real `.env` files, SMTP passwords, `ADMIN_GATE_SESSION_TOKEN` values, private keys, production logs, or full nginx configs containing secrets to public issues.

Rotate any secret that was committed, pasted into an issue, shared in a screenshot, or used in a test environment that is no longer trusted.
