# Admin Gate

[English version](README.md)

Минималистичный email-code gate для защиты веб-роутов за nginx.

## Проблема

Многие малые и средние проекты оставляют admin routes, страницы входа CMS или внутренние панели доступными из публичного интернета. Даже с сильными паролями это дешевый таргет для автоматического брута, credential stuffing, шумного bot traffic и лишней нагрузки на настоящий backend.

Admin Gate добавляет небольшой слой аутентификации перед настраиваемым protected path без изменений в защищаемом приложении.

По сути проект закрывает ту же практическую задачу, что Cloudflare-style DMZ или access layer для веб-приложений: не пускать анонимный публичный трафик к чувствительным admin URL. Отличие в том, что Admin Gate self-hosted и nginx-native, поэтому подходит проектам, где Cloudflare не подходит из-за инфраструктурной политики, compliance, стоимости, роутинга трафика или просто предпочтений.

## Как Работает

Admin Gate дает двухфакторную аутентификацию через email:

1. Nginx отправляет неаутентифицированные запросы к защищаемому path на `/admin-gate`.
2. Пользователь вводит email.
3. Admin Gate проверяет email по `ADMIN_GATE_EMAIL_WHITELIST`.
4. Admin Gate отправляет одноразовый код на этот email.
5. После ввода правильного кода Admin Gate ставит HTTP-only JWT cookie.
6. Nginx защищает настроенный path через `auth_request` и спрашивает Admin Gate, валидна ли cookie.

Защищаемый backend получает трафик только после успешной проверки email-кода.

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
- nginx не хранит shared secrets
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
ADMIN_GATE_JWT_SECRET=change-me-to-a-long-random-string
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=mailer@example.com
SMTP_PASS=change-me
SMTP_FROM="Admin Gate <mailer@example.com>"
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
ADMIN_PATH=/admin
```

`ADMIN_PATH` — защищаемый route prefix. Это может быть `/admin`, `/makaroshki`, `/cms` или любой другой path, который должен защищать nginx.

`ADMIN_GATE_LOCALE` управляет языком интерфейса приложения и email-текстов. Поддерживаются значения `en` и `ru`.

Тексты приложения хранятся в locale-файлах:

- `src/locales/en.ts`
- `src/locales/ru.ts`

Активный язык выбирается через настройку `ADMIN_GATE_LOCALE`; менять код для деплоя не нужно.

Тексты публичного экрана намеренно нейтральные. Они должны подсказывать своему пользователю, что делать, но не объяснять постороннему, какой продукт защищен, где админка и как устроена защита. Детали реализации держим в документации, а не на публичном gate screen.

Минимальный CSS публичного экрана встроен inline, чтобы не светить отдельный public asset URL, который намекает на слой защиты.

## Локальный Запуск

```bash
npm install
npm run dev
```

Откройте `http://localhost:3003/admin-gate`.

## Production Build

```bash
npm ci
npm run build
npm start
```

## Nginx

Установите include из `nginx/admin-gate.conf` и добавьте его в нужный `server` block:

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

Include защищает настроенный route prefix и проксирует `/admin-gate` в этот сервис. По умолчанию защищается `/admin`, но prefix можно заменить на любой другой, например `/makaroshki`.

Если используете статический файл `nginx/admin-gate.conf` напрямую, замените в нем блок `location ^~ /admin` на нужный route prefix. Ansible-шаблон делает это через `admin_gate_protected_path`.

Можно подключить include к одному конкретному домену, как в примере выше, или к более широкому/default `server` block, если одинаковая защита нужна на весь nginx virtual host.

## Ansible

Деплой Docker + nginx:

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

Playbook копирует текущий checkout в `/opt/admin-gate`, пишет `/opt/admin-gate/.env`, собирает локальный Docker image, перезапускает контейнер на `127.0.0.1:3003`, устанавливает nginx include, проверяет nginx и reload’ит nginx.

Для настоящих секретов используйте inventory variables или Ansible Vault, а не передачу значений через shell history.

Полезные переменные деплоя:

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

Сборка и запуск:

```bash
docker build -t admin-gate .
docker run --rm -p 3003:3003 --env-file .env admin-gate
```

## Проверки

```bash
npm run typecheck
npm test
```
