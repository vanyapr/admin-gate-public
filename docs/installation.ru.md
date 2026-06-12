# Установка

[English version](installation.md)

Admin Gate можно установить двумя практичными способами:

- через Ansible: основной вариант для повторяемого server deploy
- вручную: удобно для первой проверки, маленьких серверов или нестандартного деплоя

Оба варианта запускают Admin Gate как Docker container на `127.0.0.1:3003` и подключают nginx через include-файлы.

## Обязательные Настройки

Admin Gate нужны эти значения:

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

Отдельный mail server не нужен. Используйте любой готовый SMTP-транспорт, которому доверяете: почтовый ящик у провайдера, transactional email service или Gmail/Google Workspace.

Пример для Gmail:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-digit-app-password
SMTP_FROM="Access <your-address@gmail.com>"
```

Google документирует `smtp.gmail.com`, SSL port `465`, TLS port `587` и app-password authentication для приложений. Gmail app passwords требуют включенной 2-Step Verification. Используйте здесь app password, а не обычный пароль почтового ящика. Официальные ссылки Google: [Send email from an app](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app) и [Sign in with app passwords](https://support.google.com/accounts/answer/185833).

Защищаемые route prefixes настраиваются:

```bash
ADMIN_PATHS=/admin,/makaroshki
```

Там могут быть `/admin`, `/makaroshki`, `/cms` или любые другие nginx-style prefixes, которые должен защищать nginx. Prefix matching намеренно raw: `/wp-admin` также покрывает `/wp-admin.jpg`, как и nginx `location ^~ /wp-admin`. Для старых single-path деплоев `ADMIN_PATH=/admin` все еще поддерживается.

Для WordPress обычно нужно закрывать оба admin path:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

`/wp-admin` защищает dashboard. `/wp-login.php` защищает прямой login endpoint, в который боты обычно стучатся первым.

Если публичный frontend WordPress зависит от `/wp-admin/admin-ajax.php`, добавьте явное nginx-исключение для этого endpoint перед protected include Admin Gate или осознанно направьте этот endpoint в обычный WordPress handler.

## Вариант 1: Ansible

Ansible копирует текущий checkout на сервер, пишет env-файл, собирает Docker image, запускает контейнер, устанавливает nginx include-файлы, проверяет nginx и reload’ит nginx.

Рекомендуемый вариант: скопировать example inventory и файл переменных, затем руками заполнить локальные копии:

```bash
cp ansible/inventory.example.ini ansible/inventory.ini
mkdir -p ansible/group_vars
cp ansible/group_vars/admin_gate.example.yml ansible/group_vars/admin_gate.yml
```

Отредактируйте:

- `ansible/inventory.ini`: hostname/IP сервера и SSH user
- `ansible/group_vars/admin_gate.yml`: настройки Admin Gate, разрешенные email, SMTP credentials, protected paths и опциональный turnkey upstream

`ansible/inventory.ini` и `ansible/group_vars/admin_gate.yml` игнорируются git. Получается простой workflow: заполнил файл, запустил деплой, не светишь секреты в shell history.

Запуск playbook:

```bash
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml
```

Для публичного репозитория не коммитьте реальные `group_vars` файлы. Если нужно хранить deploy settings в git, зашифруйте настоящий файл переменных:

```bash
ansible-vault encrypt ansible/group_vars/admin_gate.yml
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml --ask-vault-pass
```

Так как реальный файл по умолчанию игнорируется, для осознанного добавления зашифрованного файла нужен явный `git add -f ansible/group_vars/admin_gate.yml`. Делайте это только после шифрования.

Одноразовые `--extra-vars` все еще работают, но они менее удобны и могут попасть в shell history.

Альтернативный одноразовый запуск:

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

Полезные переменные:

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

Пример Ansible для WordPress:

```yaml
admin_gate_protected_paths:
  - /wp-admin
  - /wp-login.php
```

Запрос email-кода и проверка кода ограничены по частоте на стороне nginx до попадания трафика в Node.js. `admin_gate_email_limit_rate` защищает `/admin-gate/request-code`; `admin_gate_verify_limit_rate` защищает `/admin-gate/verify-code`.

Сгенерируйте `admin_gate_session_token` один раз на deployment:

```bash
openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
```

Токен рендерится в nginx `http` context как `map` из значения cookie в `$admin_gate_has_session`. Поэтому защищенные запросы дешевые: после успешного входа nginx проверяет cookie локально и не дергает Docker container.

Это значит, что session token находится в nginx config. Считайте `/etc/nginx/conf.d/admin_gate_limits.conf` конфигом с секретом: держите обычный root-only доступ к серверу, не вставляйте файл в публичные тикеты и ротируйте `admin_gate_session_token`, если он утек. Выигрыш — hot path: защищенный запрос стоит nginx одного чтения cookie и одного сравнения строки.

`admin_gate_include_path` устанавливает public gate locations, внутренний `/_admin_gate_auth` endpoint и turnkey protected `location` block для каждого значения из `admin_gate_protected_paths`.

Поставьте `admin_gate_render_protected_locations: false`, если у вас уже есть nginx `location` blocks для защищаемых routes. В этом режиме playbook все равно установит gate UI locations и `/_admin_gate_auth`, но не будет генерировать конкурирующие protected `location` blocks.

`admin_gate_auth_snippet_path` устанавливает маленький auth-only snippet:

```nginx
if ($admin_gate_has_session = 0) {
    return 302 /admin-gate?return_to=$uri;
}
```

Используйте этот snippet внутри существующего nginx `location`, если нужно только проверить gate-cookie, а затем продолжить обычный handler route:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    # Существующий WordPress/PHP/static/proxy handling остается здесь.
}
```

Это основная модель интеграции: Admin Gate выдает cookie после email-code проверки, nginx проверяет эту cookie локально, а затем сам решает, что делать дальше. Для этого режима в Ansible задайте `admin_gate_render_protected_locations: false`.

`admin_backend_upstream` нужен только для turnkey protected `location` blocks, которые рендерятся в `admin_gate_include_path`. Это удобно, когда защищенный route после валидной cookie должен обслуживаться простым HTTP upstream. Если вы подключаете `admin_gate_auth.conf` внутри существующих locations, оставьте текущий `proxy_pass`, `fastcgi_pass`, `try_files` или другой handler там.

### Управление разрешенными email через Ansible

Задайте `admin_gate_email_whitelist` строкой через запятую или YAML-списком:

```yaml
admin_gate_email_whitelist:
  - owner@example.com
  - admin@example.com
```

Чтобы добавить доступ, добавьте email в список и запустите playbook заново. Чтобы убрать доступ, удалите email и запустите playbook заново. Playbook перепишет `.env` контейнера, пересоберет image, заменит container, проверит nginx и reload’ит nginx при необходимости.

После завершения playbook проверьте:

```bash
docker ps --filter name=admin-gate
curl -I http://127.0.0.1:3003/admin-gate
nginx -t
```

## Вариант 2: Ручная Установка

Сначала установите Docker и nginx на сервер.

Создайте директорию приложения:

```bash
sudo mkdir -p /opt/admin-gate
sudo chown "$USER":"$USER" /opt/admin-gate
```

Скопируйте содержимое репозитория в `/opt/admin-gate`, затем создайте `.env`:

```bash
cd /opt/admin-gate
cp .env.example .env
```

Отредактируйте `.env`:

```bash
PORT=3003
ADMIN_GATE_LOCALE=ru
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

Соберите и запустите контейнер:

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

Чтобы позже вручную добавить разрешенный email, допишите его в `ADMIN_GATE_EMAIL_WHITELIST`:

```bash
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com,new-user@example.com
```

Чтобы убрать доступ, удалите адрес из этого списка. Затем перезапустите container, чтобы приложение перечитало environment:

```bash
docker rm -f admin-gate
docker run -d \
  --name admin-gate \
  --restart unless-stopped \
  --env-file /opt/admin-gate/.env \
  -p 127.0.0.1:3003:3003 \
  admin-gate:local
```

Admin Gate проверяет `ADMIN_GATE_EMAIL_WHITELIST` до генерации кода, сохранения кода и обращения к SMTP. Вместе с nginx rate limits на `/admin-gate/request-code` это отсекает неизвестные email дешевыми проверками до начала дорогой работы по отправке писем.

Установите nginx includes:

```bash
sudo mkdir -p /etc/nginx/includes
sudo cp nginx/admin-gate-limits.conf /etc/nginx/conf.d/admin_gate_limits.conf
sudo cp nginx/admin-gate.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-limits.conf` должен загружаться в nginx `http` context, потому что `limit_req_zone` и `map` нельзя объявлять внутри `server` block. В большинстве distro-конфигов nginx `/etc/nginx/conf.d/*.conf` уже подключен из `http`. Если у вас не так, добавьте include туда вручную.

При ручной установке отредактируйте `/etc/nginx/conf.d/admin_gate_limits.conf` и замените `change_me_to_a_random_base64url_or_hex_value_32_chars_min` на ровно тот же `ADMIN_GATE_SESSION_TOKEN`, который указан в `/opt/admin-gate/.env`. Nginx использует это значение для локальной проверки cookie. Если меняете `ADMIN_GATE_COOKIE_NAME`, также замените `$cookie_admin_gate_session` в этом map на соответствующую nginx cookie variable.

Если у вас уже есть nginx locations для защищаемых routes, добавьте auth-only snippet внутрь этих существующих locations:

```bash
sudo cp nginx/admin-gate-base.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-base.conf` отдает gate UI и внутренний auth endpoint, но не определяет protected `location` blocks, поэтому не конфликтует с существующими locations.

```nginx
location ^~ /admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    proxy_pass http://existing_admin_backend;
}
```

Для PHP/WordPress оставьте существующую PHP-обработку и добавьте snippet перед ней:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    try_files $uri $uri/ /index.php?$args;
}
```

Если вам удобнее turnkey HTTP upstream, продублируйте protected-блок `location ^~ /admin` в `/etc/nginx/includes/admin_gate.conf` и замените каждую копию на нужный route prefix.

Добавьте include внутрь нужного nginx `server` block:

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

Проверьте и перезагрузите nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Проверка

Проверьте gate напрямую:

```bash
curl -I http://127.0.0.1:3003/admin-gate
```

Проверьте публичный route:

```bash
curl -I https://example.com/admin
```

Неаутентифицированные запросы должны редиректиться на `/admin-gate` со значением `return_to` без query string. Например, запрос к `https://example.com/makaroshki/reports` редиректится на `/admin-gate?return_to=/makaroshki/reports`; после принятого кода браузер возвращается на `/makaroshki/reports`, а nginx пропускает этот запрос дальше через существующий handler защищенного route.

Стандартные nginx snippets намеренно используют `$uri`, а не raw `$request_uri`, поэтому query string не сохраняется. Так мы избегаем кривых редиректов, когда исходный URL содержит `&`, и не усложняем nginx config. Если конкретному deployment нужен точный возврат со всеми query params, добавьте отдельную encoded redirect-state strategy перед использованием raw `$request_uri`.
