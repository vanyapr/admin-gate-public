# Contributing

Links:

- [Русская версия](CONTRIBUTING.ru.md)
- [README](README.md)
- [License](LICENSE)

Admin Gate is intentionally small. Contributions should keep it that way.

## Project Direction

Good changes usually do one of these things:

- make deployment simpler
- make nginx integration clearer
- improve security without adding heavy operational cost
- improve tests or documentation
- fix real bugs in the email-code flow, localization, Docker, or Ansible setup

Avoid changes that add framework layers, background services, databases, queues, dashboards, or complex abstractions without a concrete production need.

## Before Opening a Pull Request

1. Read `README.md`, `docs/installation.md`, and `docs/application.md`.
2. Keep the change small and focused.
3. Update English and Russian documentation when behavior, configuration, deployment, or user-facing text changes.
4. Do not commit real secrets, hostnames that should stay private, SMTP credentials, session tokens, private keys, dumps, or production logs.
5. Use Node.js `22.12` or newer.
6. Run the checks:

```bash
npm run typecheck
npm test
npm run build
```

For documentation-only changes, `git diff --check` is enough unless the changed docs include generated examples that should be tested.

## Code Style

- Prefer explicit functions over clever abstractions.
- Keep runtime dependencies minimal.
- Keep hot-path nginx checks cheap.
- Keep public UI text neutral: it should help allowed users, not explain the protection scheme to strangers.
- Store user-facing text in locale files.
- Add tests for behavior changes.

## Security Reports

Do not open a public issue for a vulnerability that can help bypass the gate, leak secrets, or weaken the nginx integration. Report it privately to the maintainer first.

## License

By contributing, you agree that your contribution is provided under the project license: `0BSD`.
