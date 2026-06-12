# Roadmap

Links:

- [Русская версия](ROADMAP.ru.md)
- [README](README.md)

## Done

- Public repository baseline: secrets moved to environment variables.
- TypeScript runtime structure.
- Test suite with coverage gate.
- Nginx integration through local cookie checks, with `auth_request` kept only as a compatibility endpoint.
- Ansible playbook for Docker build/run deployment and nginx include installation.
- Docker image build path.
- English and Russian documentation.
- English and Russian application UI and email text through file-based locales and `ADMIN_GATE_LOCALE`.
- Polished responsive application screens with inline CSS and no public style asset path.
- Neutral public UI copy that avoids exposing product or admin implementation details.
- Documentation that states product scope, fit, and security boundaries.
- Separate English and Russian installation guides for Ansible and manual deployment.
- Detailed English application documentation for modules, functions, routes, and tradeoffs.
- Multiple protected route prefixes through `ADMIN_PATHS` and `admin_gate_protected_paths`.
- Nginx rate limits for email-code request and code verification endpoints.
- Return to the originally requested protected path after successful email-code verification.
- Documentation for allowed-email management and cheap-first email checks before SMTP work.
- WordPress `/wp-admin` and `/wp-login.php` protection examples.
- Documentation for using ready SMTP transports such as Gmail.
- Detailed source comments for runtime flow, tradeoffs, and expected behavior in `src`.
- Example Ansible inventory and group variables files for file-based deploy configuration.
- Auth-only nginx snippet and Ansible switch for existing protected locations, so nginx can check the gate cookie and then continue its normal route handler.
- Explicit raw-prefix semantics for protected paths, matching nginx `location ^~` behavior.
- Nginx-local session cookie fast path with `ADMIN_GATE_SESSION_TOKEN`, so protected requests do not call the Docker container after login.
- Top-of-document navigation links in English and Russian documentation.
- Project metadata documents: `LICENSE`, `CONTRIBUTING.md`, and `CONTRIBUTING.ru.md`.
- Publication readiness documents and checks: CI workflow, security policy, changelog, production checklist, package metadata, Docker run check, Ansible syntax check, and public screenshot.

## Next

- Add optional PM2 example for non-Docker servers.
- Push the clean public history to `vanyapr/admin-gate-public`.
