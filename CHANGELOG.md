# Changelog

Links:

- [Русская версия](CHANGELOG.ru.md)
- [README](README.md)
- [Roadmap](ROADMAP.md)

## 0.1.0 - Initial Public Release

Initial public-ready version of Admin Gate.

Includes:

- email-code gate for protected nginx route prefixes
- nginx-local session cookie fast path
- Docker deployment
- Ansible deployment
- English and Russian UI/email text
- English and Russian documentation
- nginx rate limits for code request and code verification endpoints
- tests with 100% coverage
- `0BSD` license

Known limitations:

- no database or distributed code store
- no replacement for the protected application's own authentication
- no WAF, bot-management, IDS/IPS, SIEM, or DDoS protection
- standard snippets preserve protected path redirects, not full complex query strings
