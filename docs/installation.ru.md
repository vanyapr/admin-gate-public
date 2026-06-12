# Установка

Ссылки:

- [English version](installation.md)
- [README](../README.ru.md)
- [Документация приложения](application.ru.md)
- [Production checklist](production-checklist.ru.md)

Admin Gate можно установить двумя способами:

- через Ansible — основной вариант для повторяемого деплоя;
- вручную — удобно для первой проверки, маленького сервера или нестандартной схемы.

Оба варианта запускают Admin Gate как Docker-контейнер на `127.0.0.1:3003` и подключают nginx через include-файлы.

Для локальной разработки и ручного запуска через Node.js нужен Node.js `22.12` или новее. Docker-сборка использует образ `node:22-alpine`.

## Обязательные настройки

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

Отдельный почтовый сервер не нужен. Используйте любой готовый SMTP-транспорт: почтовый ящик у провайдера, сервис транзакционной почты, Gmail или Google Workspace.

Пример для Gmail:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-16-digit-app-password
SMTP_FROM="Access <your-address@gmail.com>"
```

Google документирует `smtp.gmail.com`, SSL-порт `465`, TLS-порт `587` и вход по паролю приложения. Для Gmail используйте пароль приложения, а не обычный пароль ящика. Пароли приложений требуют включенной двухэтапной проверки. Официальные ссылки Google: [Send email from an app](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app) и [Sign in with app passwords](https://support.google.com/accounts/answer/185833).

Защищаемые префиксы задаются так:

```bash
ADMIN_PATHS=/admin,/makaroshki
```

Можно указать `/admin`, `/makaroshki`, `/cms` или любые другие префиксы, которые должен защищать nginx. Проверка префиксная: `/wp-admin` также покрывает `/wp-admin.jpg`, как и nginx `location ^~ /wp-admin`. Для старых установок поддерживается `ADMIN_PATH=/admin`.

Для WordPress обычно закрывают оба пути:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

`/wp-admin` защищает админку. `/wp-login.php` защищает прямой вход, куда часто стучатся боты.

Если публичная часть WordPress использует `/wp-admin/admin-ajax.php`, добавьте для этого endpoint явное исключение nginx перед include Admin Gate или осознанно направьте этот endpoint в обычный обработчик WordPress.

## Вариант 1: Ansible

Ansible копирует текущий checkout на сервер, пишет `.env`, собирает Docker-образ, запускает контейнер, ставит nginx include-файлы, проверяет nginx и перезагружает его.

Скопируйте пример inventory и файл переменных:

```bash
cp ansible/inventory.example.ini ansible/inventory.ini
mkdir -p ansible/group_vars
cp ansible/group_vars/admin_gate.example.yml ansible/group_vars/admin_gate.yml
```

Отредактируйте:

- `ansible/inventory.ini` — адрес сервера и пользователь SSH;
- `ansible/group_vars/admin_gate.yml` — настройки Admin Gate, разрешенные email, SMTP, защищаемые пути и опциональный апстрим для готового режима.

`ansible/inventory.ini` и `ansible/group_vars/admin_gate.yml` игнорируются git. Получается простой процесс: заполнили файл, запустили деплой, не засветили секреты в истории shell.

Запустите playbook:

```bash
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml
```

Не коммитьте реальные `group_vars` файлы в публичный репозиторий. Если нужно хранить настройки деплоя в git, сначала зашифруйте файл:

```bash
ansible-vault encrypt ansible/group_vars/admin_gate.yml
ansible-playbook -i ansible/inventory.ini ansible/admin-gate-nginx.yml --ask-vault-pass
```

Так как реальный файл по умолчанию игнорируется, для добавления зашифрованного файла нужен явный `git add -f ansible/group_vars/admin_gate.yml`. Делайте это только после шифрования.

Одноразовые `--extra-vars` тоже работают, но хуже подходят для секретов: они могут попасть в историю shell.

Пример одноразового запуска:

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

Пример для WordPress:

```yaml
admin_gate_protected_paths:
  - /wp-admin
  - /wp-login.php
```

Запрос email-кода и проверка кода ограничены в nginx до попадания трафика в Node.js. `admin_gate_email_limit_rate` защищает `/admin-gate/request-code`; `admin_gate_verify_limit_rate` защищает `/admin-gate/verify-code`.

Сгенерируйте `admin_gate_session_token` один раз на деплой:

```bash
openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
```

Токен попадает в nginx `http` context как `map` из значения cookie в `$admin_gate_has_session`. Поэтому защищенные запросы дешевые: после успешного входа nginx проверяет cookie локально и не дергает Docker-контейнер.

Токен находится в конфиге nginx. Считайте `/etc/nginx/conf.d/admin_gate_limits.conf` конфигом с секретом: держите доступ к серверу под контролем, не вставляйте файл в публичные тикеты и ротируйте `admin_gate_session_token`, если он утек. Выигрыш — быстрый путь: защищенный запрос стоит nginx одного чтения cookie и одного сравнения строки.

`admin_gate_include_path` устанавливает публичные пути Admin Gate, внутренний `/_admin_gate_auth` endpoint и готовый защищенный `location` для каждого значения из `admin_gate_protected_paths`.

Поставьте `admin_gate_render_protected_locations: false`, если на сервере уже есть свои `location` для защищаемых путей. В этом режиме playbook установит пути Admin Gate и `/_admin_gate_auth`, но не будет генерировать конкурирующие защищенные `location`.

`admin_gate_auth_snippet_path` устанавливает небольшой snippet только с проверкой cookie:

```nginx
if ($admin_gate_has_session = 0) {
    return 302 /admin-gate?return_to=$uri;
}
```

Используйте snippet внутри существующего nginx `location`, если нужно только проверить cookie доступа и продолжить обычную обработку:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    # Здесь остается существующая обработка WordPress, PHP, static или proxy.
}
```

Это основная модель интеграции: Admin Gate выдает cookie после проверки кода, nginx проверяет cookie локально и сам решает, что делать с запросом. Для этого режима в Ansible задайте `admin_gate_render_protected_locations: false`.

`admin_backend_upstream` нужен только для готовых защищенных `location`, которые рендерятся в `admin_gate_include_path`. Это удобно, когда защищенный путь после валидной cookie должен обслуживаться простым HTTP-апстримом. Если вы подключаете `admin_gate_auth.conf` внутри существующих `location`, оставьте текущий `proxy_pass`, `fastcgi_pass`, `try_files` или другой обработчик там.

### Управление разрешенными email через Ansible

Задайте `admin_gate_email_whitelist` строкой через запятую или YAML-списком:

```yaml
admin_gate_email_whitelist:
  - owner@example.com
  - admin@example.com
```

Чтобы добавить доступ, добавьте email в список и запустите playbook заново. Чтобы убрать доступ, удалите email и снова запустите playbook. Playbook перепишет `.env`, пересоберет образ, заменит контейнер, проверит nginx и перезагрузит nginx при необходимости.

После деплоя проверьте:

```bash
docker ps --filter name=admin-gate
curl -I http://127.0.0.1:3003/admin-gate
nginx -t
```

## Вариант 2: ручная установка

Сначала установите Docker и nginx.

Создайте директорию приложения:

```bash
sudo mkdir -p /opt/admin-gate
sudo chown "$USER":"$USER" /opt/admin-gate
```

Скопируйте репозиторий в `/opt/admin-gate`, затем создайте `.env`:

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

Чтобы вручную добавить разрешенный email, допишите его в `ADMIN_GATE_EMAIL_WHITELIST`:

```bash
ADMIN_GATE_EMAIL_WHITELIST=owner@example.com,admin@example.com,new-user@example.com
```

Чтобы убрать доступ, удалите адрес из списка. Затем перезапустите контейнер, чтобы приложение перечитало переменные окружения:

```bash
docker rm -f admin-gate
docker run -d \
  --name admin-gate \
  --restart unless-stopped \
  --env-file /opt/admin-gate/.env \
  -p 127.0.0.1:3003:3003 \
  admin-gate:local
```

Admin Gate проверяет `ADMIN_GATE_EMAIL_WHITELIST` до генерации кода, сохранения кода и обращения к SMTP. Вместе с лимитами nginx это отсекает неизвестные email дешевыми проверками.

Установите include-файлы nginx:

```bash
sudo mkdir -p /etc/nginx/includes
sudo cp nginx/admin-gate-limits.conf /etc/nginx/conf.d/admin_gate_limits.conf
sudo cp nginx/admin-gate.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-limits.conf` должен загружаться в nginx `http` context, потому что `limit_req_zone` и `map` нельзя объявлять внутри `server` block. В большинстве дистрибутивных конфигов nginx `/etc/nginx/conf.d/*.conf` уже подключен из `http`. Если у вас не так, добавьте include туда вручную.

При ручной установке отредактируйте `/etc/nginx/conf.d/admin_gate_limits.conf`: замените `change_me_to_a_random_base64url_or_hex_value_32_chars_min` на тот же `ADMIN_GATE_SESSION_TOKEN`, который указан в `/opt/admin-gate/.env`. Если меняете `ADMIN_GATE_COOKIE_NAME`, также замените `$cookie_admin_gate_session` в `map` на соответствующую переменную cookie nginx.

Если у вас уже есть nginx `location` для защищаемых путей, используйте base include и snippet:

```bash
sudo cp nginx/admin-gate-base.conf /etc/nginx/includes/admin_gate.conf
sudo cp nginx/admin-gate-auth-snippet.conf /etc/nginx/includes/admin_gate_auth.conf
```

`admin-gate-base.conf` отдает интерфейс Admin Gate и внутренний auth endpoint, но не определяет защищенные `location`, поэтому не конфликтует с существующими правилами.

```nginx
location ^~ /admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    proxy_pass http://existing_admin_backend;
}
```

Для PHP или WordPress оставьте текущую PHP-обработку и добавьте snippet перед ней:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    try_files $uri $uri/ /index.php?$args;
}
```

Если нужен готовый HTTP-апстрим, продублируйте protected-блок `location ^~ /admin` в `/etc/nginx/includes/admin_gate.conf` и замените префикс на нужный.

Добавьте include в нужный nginx `server` block:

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

Проверьте Admin Gate напрямую:

```bash
curl -I http://127.0.0.1:3003/admin-gate
```

Проверьте публичный путь:

```bash
curl -I https://example.com/admin
```

Неаутентифицированные запросы должны редиректиться на `/admin-gate` со значением `return_to` без query string. Например, запрос к `https://example.com/makaroshki/reports` редиректится на `/admin-gate?return_to=/makaroshki/reports`; после принятого кода браузер возвращается на `/makaroshki/reports`, а nginx пропускает запрос дальше через обычный обработчик защищенного пути.

Стандартные nginx snippets используют `$uri`, а не raw `$request_uri`, поэтому query string не сохраняется. Так мы избегаем кривых редиректов, когда исходный URL содержит `&`, и не усложняем конфиг nginx. Если конкретному деплою нужен точный возврат со всеми query-параметрами, добавьте отдельную стратегию кодированного состояния редиректа перед использованием raw `$request_uri`.
