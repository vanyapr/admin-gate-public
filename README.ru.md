# Admin Gate

[English version](README.md)

Минималистичный email-code gate для защиты веб-роутов за nginx.

## Проблема

Многие малые и средние проекты оставляют admin routes, страницы входа CMS или внутренние панели доступными из публичного интернета. Даже с сильными паролями это дешевый таргет для автоматического брута, credential stuffing, шумного bot traffic и лишней нагрузки на настоящий backend.

Admin Gate добавляет небольшой слой аутентификации перед настраиваемыми route prefixes без изменений в защищаемом сайте или приложении.

По сути проект закрывает ту же практическую задачу, что Cloudflare-style DMZ или access layer для веб-приложений: не пускать анонимный публичный трафик к чувствительным admin URL. Отличие в том, что Admin Gate self-hosted и nginx-native, поэтому подходит проектам, где Cloudflare не подходит из-за инфраструктурной политики, compliance, стоимости, роутинга трафика или просто предпочтений.

## Как Работает

Admin Gate дает двухфакторную аутентификацию через email:

1. Nginx перехватывает запросы к защищаемому path и проверяет, есть ли у браузера валидная gate-cookie.
2. Пользователь вводит email.
3. Admin Gate проверяет email по `ADMIN_GATE_EMAIL_WHITELIST`.
4. Admin Gate отправляет одноразовый код на этот email.
5. После ввода правильного кода Admin Gate ставит HTTP-only cookie с opaque session token.
6. Браузер возвращается на исходный защищаемый path.
7. Nginx проверяет cookie локально через `$cookie_admin_gate_session` и `map`. Если cookie валидна, nginx продолжает обычный handler для этого route.

Исходный route сайта получает трафик только после успешной проверки email-кода. В терминах nginx Admin Gate — это guard перед настроенным route prefix; после валидной cookie nginx продолжает запрос в следующий upstream, PHP handler, static handler или существующую site chain. Admin Gate не обязан сам проксировать защищаемое приложение.

## Возможности

- Защищает один или несколько nginx route prefixes: например `/admin`, `/cms` или `/makaroshki`.
- Возвращает браузер на исходный защищенный path после успешной проверки email-кода.
- Не требует изменений в защищаемом сайте: Admin Gate выдает gate-cookie, а nginx проверяет ее локально и решает, пропускать ли запрос дальше.
- Ограничивает частоту запросов email-кода и проверки кода на уровне nginx до попадания трафика в Node.js.
- Поддерживает русский и английский интерфейс/email-тексты через locale-файлы.

## Чем Является

Admin Gate — это:

- дешевый и прямолинейный 2FA-слой перед чувствительными web routes
- прагматичный ответ на брут публичных admin/CMS/internal URL
- self-hosted альтернатива Cloudflare-style access/DMZ layer, когда Cloudflare не подходит
- реальный продуктовый инструмент, который уже решает узкую production-задачу
- небольшая связка nginx + Docker + email-code, которую маленькая команда может понять, задеплоить и дебажить без enterprise-церемоний

## Чем Не Является

Admin Gate — это не:

- замена авторизации внутри защищаемого приложения
- замена сильных паролей, ролей пользователей, сессий, audit logs или permission checks
- military-grade security system
- WAF, DDoS protection, SIEM, IDS/IPS, bot-management platform или vulnerability scanner
- гарантия, что защищаемое приложение безопасно после прохождения gate
- готовое решение для high-compliance окружений без дополнительного review, логирования, мониторинга и operational controls

Модель намеренно простая и лобовая: отрезать анонимный публичный трафик до чувствительного route, потребовать разрешенный email плюс одноразовый код и не менять исходное приложение.

## Статус

Репозиторий подготовлен к публичной публикации:

- секреты читаются из environment variables
- nginx хранит только opaque session token, нужный для локальной проверки cookie
- nginx ограничивает частоту запросов email-кода и проверки кода до попадания трафика в Node.js
- production build работает через TypeScript
- тесты запускаются с coverage gate
- есть варианты доставки через Docker и Ansible
- интерфейс приложения и email-тексты поддерживают английский и русский языки

Перед публикацией старого private repo ротируйте все секреты, которые когда-либо попадали в git, и чистите или пересоздавайте историю. Удалить секреты только из последнего коммита недостаточно.

## Конфигурация

Скопируйте `.env.example` и заполните реальные значения:

```bash
cp .env.example .env
```

Обязательные переменные:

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

Опциональные переменные:

```bash
PORT=3003
ADMIN_GATE_LOCALE=ru
ADMIN_GATE_BASE_PATH=/admin-gate
ADMIN_GATE_COOKIE_NAME=admin_gate_session
ADMIN_GATE_COOKIE_MAX_AGE_SECONDS=86400
ADMIN_GATE_CODE_TTL_SECONDS=300
ADMIN_GATE_ATTEMPT_WINDOW_SECONDS=600
ADMIN_GATE_ATTEMPT_LIMIT=10
ADMIN_PATHS=/admin,/makaroshki
```

`ADMIN_PATHS` — список защищаемых nginx-style prefixes через запятую. Там могут быть `/admin`, `/makaroshki`, `/cms` или любые другие prefixes, которые должен защищать nginx. Prefix matching намеренно raw: `/wp-admin` также покрывает `/wp-admin.jpg`, потому что nginx `location ^~ /wp-admin` работает так же. `ADMIN_PATH=/admin` все еще поддерживается для старых single-path деплоев.

`ADMIN_GATE_SESSION_TOKEN` — значение, которое nginx принимает в успешной gate-cookie. Сгенерируйте случайное base64url или hex значение длиной минимум 32 символа. Ротация этого значения инвалидирует текущие gate-сессии.

Да, этот токен рендерится в nginx config, и его нужно считать секретом. Это осознанный tradeoff: зато nginx валидирует защищенные запросы локальным сравнением строки, без запроса в Admin Gate container на каждый admin page load.

Пример для WordPress:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

Защищайте оба path. `/wp-admin` закрывает dashboard, а `/wp-login.php` закрывает прямой login endpoint.

## Разрешенные Email

`ADMIN_GATE_EMAIL_WHITELIST` — полный список email-адресов, которым разрешено запрашивать одноразовый код:

```bash
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
```

Чтобы добавить пользователя, добавьте email в список через запятую и перезапустите или задеплойте заново Admin Gate container. Чтобы убрать доступ, удалите email из списка и перезапустите или задеплойте заново container. Приложение нормализует email-адреса на старте: убирает пробелы по краям и приводит к нижнему регистру.

Порядок обработки намеренно построен от дешевых проверок к дорогим:

1. nginx ограничивает частоту запросов к `/admin-gate/request-code`.
2. Admin Gate нормализует отправленный email.
3. Admin Gate проверяет, есть ли email в `ADMIN_GATE_EMAIL_WHITELIST`.
4. Только после этого генерирует код, сохраняет его и обращается к SMTP.

Неизвестные email не запускают отправку письма и генерацию кода. В связке с nginx rate limits это дает сильную защиту: чужой шум упирается в дешевые проверки, а не в дорогую работу mailer.

## SMTP Transport

Admin Gate не требует поднимать собственный mail server. Обычно удобнее использовать готовый SMTP-транспорт: почтовый ящик у провайдера, transactional email service или Gmail/Google Workspace mailbox.

Пример для Gmail:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-digit-app-password
SMTP_FROM="Access <your-address@gmail.com>"
```

Google документирует `smtp.gmail.com`, SSL port `465`, TLS port `587` и app-password authentication для приложений. Для Gmail используйте app password, а не обычный пароль аккаунта; app passwords доступны аккаунтам с включенной 2-Step Verification. Официальные ссылки Google: [Send email from an app](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app) и [Sign in with app passwords](https://support.google.com/accounts/answer/185833).

`ADMIN_GATE_LOCALE` управляет языком интерфейса приложения и email-текстов. Поддерживаются значения `en` и `ru`.

Тексты приложения хранятся в locale-файлах:

- `src/locales/en.ts`
- `src/locales/ru.ts`

Активный язык выбирается через настройку `ADMIN_GATE_LOCALE`; менять код для деплоя не нужно.

Тексты публичного экрана намеренно нейтральные. Они должны подсказывать своему пользователю, что делать, но не объяснять постороннему, какой продукт защищен, где админка и как устроена защита. Детали реализации держим в документации, а не на публичном gate screen.

Минимальный CSS публичного экрана встроен inline, чтобы не светить отдельный public asset URL, который намекает на слой защиты.

## Установка

Используйте отдельную инструкцию:

- [Инструкция на русском](docs/installation.ru.md)
- [Инструкция на английском](docs/installation.md)

## Локальный Запуск

```bash
npm install
npm run dev
```

Откройте `http://localhost:3003/admin-gate`.

## Проверки

```bash
npm run typecheck
npm test
```
