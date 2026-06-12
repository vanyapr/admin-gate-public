# Application Documentation

Links:

- [Русская версия](application.ru.md)
- [README](../README.md)
- [Installation](installation.md)
- [Security policy](../SECURITY.md)

This document explains how Admin Gate works internally. It is intentionally detailed: every module, function, route, and integration point is described with what it does, what happens at runtime, and why the implementation is kept this way.

## Product Shape

Admin Gate is a small Express application that sits behind nginx and in front of protected route prefixes.

The system has four moving parts:

- nginx receives public traffic.
- Admin Gate handles the email-code flow.
- SMTP delivers one-time codes.
- The original protected route receives traffic only after nginx accepts the Admin Gate session cookie.

The application intentionally does not know how the protected site or backend authenticates its own users. Admin Gate handles only the email-code flow and session-cookie issuance; nginx performs the hot-path cookie check locally.

## Request Flow

The normal flow is:

1. A user requests a protected route such as `/admin`, `/cms`, or `/makaroshki`.
2. nginx checks the configured session cookie through `$cookie_admin_gate_session` and `$admin_gate_has_session`.
3. If the cookie is missing or does not match the configured session token, nginx redirects the browser to `/admin-gate?return_to=$uri`.
4. The user enters an allowed email address.
5. Admin Gate sends a one-time code to that email address.
6. The user enters the code.
7. Admin Gate writes an HTTP-only cookie containing the opaque session token. The cookie is scoped to the protected route prefix, or to `/` when multiple protected prefixes are configured.
8. The redirect page sends the browser back to the originally requested protected path.
9. nginx starts allowing that protected route request to continue through the configured route handler.

This keeps the protected site unchanged. It also keeps the public gate screen neutral: it tells legitimate users what to do, but does not explain the protected product or security scheme to strangers.

## User-Facing Features

- Protect one or more route prefixes on an existing nginx server.
- Run the email-code gate without changing the protected site.
- Return the browser to the protected path that originally triggered the gate.
- Keep the public gate screen neutral and avoid exposing protected product details.
- Rate-limit email-code and code-verification endpoints at nginx before Node.js receives the request.
- Reject emails outside the allowlist before generating codes or calling SMTP.

## `src/server.ts`

`src/server.ts` is the process entrypoint.

It does three things:

1. Calls `loadConfig()` from `src/config.ts`.
2. Creates a real SMTP mailer with `createMailer(config)`.
3. Creates and starts the Express app with `createApp(...)`.

Why it is this small:

- It keeps runtime startup simple.
- It makes `src/app.ts` testable without binding a real TCP port.
- It keeps dependency wiring in one obvious place.

The startup log prints the local listening URL. This log is operational only; the public UI does not expose the product name or protected route details.

## `src/config.ts`

`src/config.ts` converts environment variables into a typed `AppConfig`.

### `AppConfig`

`AppConfig` is the single runtime configuration object used by the rest of the application.

Fields:

- `port`: TCP port for the Express process.
- `locale`: active UI/email locale, currently `en` or `ru`.
- `basePath`: public path where the gate UI lives, default `/admin-gate`.
- `adminPath`: first protected route prefix and fallback post-login redirect target, default `/admin`.
- `adminPaths`: all protected route prefixes parsed from `ADMIN_PATHS` or legacy `ADMIN_PATH`.
- `adminCookiePath`: cookie path. It is the single protected path for one-prefix deployments and `/` when multiple prefixes are configured.
- `sessionToken`: opaque value nginx accepts in the successful gate cookie.
- `emailWhitelist`: list of allowed email addresses.
- `cookieName`: name of the gate session cookie.
- `cookieMaxAgeMs`: lifetime of the successful gate session cookie.
- `codeTtlMs`: lifetime of a one-time code.
- `attemptWindowMs`: time window for rate limiting.
- `attemptLimit`: maximum attempts in the rate-limit window.
- `smtp`: SMTP connection and sender settings.

Why this shape:

- A single config object is easy to pass into tests and app factories.
- Values are parsed once at startup, not repeatedly inside request handlers.
- Milliseconds are used internally because JavaScript timers and timestamps are millisecond-based.

### `required(env, key)`

Reads a required environment variable.

What it does:

- Gets `env[key]`.
- Throws a clear error if the value is missing or empty.
- Returns the string value otherwise.

Why:

- Missing secrets or SMTP values should fail fast at startup.
- A broken deployment should not start and then fail halfway through an authentication flow.

### `intFromEnv(env, key, fallback, min = 1)`

Parses an integer environment variable.

What it does:

- Returns `fallback` when the variable is not set.
- Parses the value as base-10 integer.
- Rejects non-numeric values and values below `min`.

Why:

- Operational settings like TTLs and limits must be valid numbers.
- Rejecting bad values early is cheaper than debugging strange runtime behavior later.

### `boolFromEnv(env, key, fallback)`

Parses boolean environment variables.

What it accepts:

- `true`
- `false`

Why it is strict:

- Values like `yes`, `1`, and `on` are convenient but ambiguous across tools.
- The `.env` file is explicit and easy to read.

### `normalizePath(value, key)`

Validates and normalizes URL path prefixes.

What it does:

- Requires the path to start with `/`.
- Removes trailing slashes, except when the value is exactly `/`.

Why:

- Express and nginx route matching should use stable path values.
- `/admin` and `/admin/` should not accidentally become two different deployment shapes.

### `pathListFromEnv(env)`

Reads protected route prefixes.

What it does:

- Uses `ADMIN_PATHS` when set.
- Falls back to legacy `ADMIN_PATH`.
- Falls back to `/admin`.
- Splits comma-separated values.
- Trims whitespace.
- Normalizes every path.
- Removes duplicates.
- Rejects an empty list.

Why:

- Several unrelated routes can be protected by one gate instance.
- Single-path deployments remain backward-compatible.
- Deduplication keeps nginx and cookie behavior predictable.

Cookie path behavior:

- one protected path: cookie path is that path
- multiple protected paths: cookie path is `/`

This is necessary because browsers do not support one cookie with several independent path scopes.

Tradeoff:

- With several protected paths, the gate cookie is sent to more routes on the same host.
- The cookie is still HTTP-only, and nginx still decides which routes are protected.

### `localeFromEnv(env)`

Reads `ADMIN_GATE_LOCALE`.

What it does:

- Defaults to `en`.
- Accepts only `en` and `ru`.
- Throws for unsupported locales.

Why:

- The app currently ships only English and Russian locale files.
- Failing fast prevents deploying a language that cannot render correctly.

### `loadConfig(env = process.env)`

Builds the full `AppConfig`.

Important behavior:

- `ADMIN_PATHS` is parsed before the final config object is built.
- `ADMIN_GATE_EMAIL_WHITELIST` is split by comma.
- Emails are trimmed and lowercased.
- Empty whitelist entries are removed.
- An empty whitelist is rejected.
- TTL values are converted from seconds to milliseconds.

Why:

- Lowercasing avoids simple case-mismatch failures.
- Comma-separated emails are easy to set in `.env`, Docker, and Ansible.
- Rejecting an empty whitelist prevents accidentally opening a broken flow.

## `src/i18n.ts` And `src/locales/*`

The application uses a deliberately small file-based localization system.

### `Messages`

`Messages` defines every string the UI and email sender need.

It includes:

- page titles
- form labels
- button labels
- email subject/body builders
- redirect text

Dynamic strings are functions, for example:

```ts
codeSentTitle: (email: string) => string
emailText: (code: string) => string
```

Why:

- Dynamic strings stay in locale files with the rest of the language.
- Templates do not assemble user-facing sentences themselves.

### `src/locales/en.ts`

English UI and email copy.

The copy is intentionally neutral. It does not mention Admin Gate, the admin panel, the protected route, or the security architecture.

Why:

- A legitimate user knows why they are there.
- A stranger should not receive a helpful explanation of the protected system.

### `src/locales/ru.ts`

Russian UI and email copy, with the same neutral-content rule.

Why:

- The app can be deployed in Russian-speaking operations without changing code.
- The structure mirrors `en.ts`, so adding or reviewing strings is straightforward.

### `getMessages(locale)`

Returns the message file for the selected locale.

Why this is not a full i18n framework:

- There are only two locales.
- There is no runtime language switcher.
- File-based strings are enough and avoid another dependency.

## `src/mailer.ts`

`src/mailer.ts` owns SMTP delivery.

### `Mailer`

The `Mailer` type is an interface-like object:

```ts
sendCode(email: string, code: string): Promise<void>
```

Why:

- `src/app.ts` depends on a small contract, not directly on Nodemailer.
- Tests can inject a fake mailer without connecting to SMTP.

### `createMailer(config)`

Creates a real Nodemailer-backed mailer.

What happens:

1. The active locale is loaded with `getMessages(config.locale)`.
2. A Nodemailer transporter is created from SMTP config.
3. `sendCode(email, code)` calls `transporter.sendMail(...)`.

Why:

- Nodemailer is battle-tested for SMTP.
- The app does not implement SMTP itself.
- Locale-aware email subject and body are selected once when the mailer is created.

Operational note:

- Admin Gate is designed to work with ready SMTP transports.
- A hosted mailbox, transactional email provider, or Gmail/Google Workspace mailbox is enough.
- For Gmail, use `smtp.gmail.com` with an app password, not the regular mailbox password.

## `src/app.ts`

`src/app.ts` contains the Express app factory and the request flow.

The file is organized around a testable `createApp(...)` function rather than starting the server directly.

### `CodeRecord`

Internal shape stored for every generated code:

```ts
{
  code: string;
  expiresAt: number;
}
```

Why:

- The code value and expiry timestamp are all the app needs.
- A database would add operational complexity for this small single-process gate.

### `AppDependencies`

Dependencies accepted by `createApp(...)`.

Fields:

- `config`: runtime configuration.
- `mailer`: object that can send one-time codes.
- `now`: optional clock function for tests.
- `generateCode`: optional code generator for tests.

Why:

- Injecting `mailer`, `now`, and `generateCode` makes tests deterministic.
- Production code still uses simple defaults.

### `codes`

In-memory `Map<string, CodeRecord>`.

Key:

- normalized email address

Value:

- one-time code and expiry timestamp

Why in-memory:

- This project is intentionally small and cheap to operate.
- Codes are short-lived.
- A process restart invalidates pending codes, which is acceptable for this gate.

Tradeoff:

- Multiple app replicas would not share codes.
- If horizontal scaling is required, this map should move to Redis or another shared store.

### `attempts`

In-memory `Map<string, number[]>` used for coarse rate limiting.

Key:

- client IP

Value:

- timestamps of recent attempts

Why:

- It blocks noisy repeated attempts without adding Redis or a rate-limiting service.
- It is good enough for the intended small deployment shape.

Tradeoff:

- It is process-local.
- It is not a replacement for upstream DDoS/bot protection.

### `getClientIp(req)`

Returns the best available client IP.

Order:

1. `req.ip`
2. `req.socket.remoteAddress`
3. `unknown`

Why:

- Express populates `req.ip`, especially when `trust proxy` is configured.
- The socket fallback keeps the limiter functional in direct/local cases.

### `isRateLimited(ip, config, now)`

Checks and records a request attempt.

What happens:

1. Reads existing timestamps for the IP.
2. Keeps only timestamps inside `attemptWindowMs`.
3. Adds the current timestamp.
4. Stores the updated list.
5. Returns true when the count is above `attemptLimit`.

Why it records before returning:

- Every attempt counts, including the one that crosses the limit.

Why it is simple:

- The gate needs a cheap abuse brake, not a full traffic-management platform.

### `createSession(config)`

Returns the opaque session token after a successful code check.

What it does:

- Returns `config.sessionToken`.

Why this is static:

- nginx can compare `$cookie_admin_gate_session` locally through a `map`.
- Protected requests do not make a subrequest to the Node.js container.
- Rotating `ADMIN_GATE_SESSION_TOKEN` immediately invalidates existing gate cookies.

Tradeoff:

- The token is present in nginx config, so nginx config must be treated as secret-bearing server configuration.
- The hot path is effectively free for this use case: one nginx cookie variable lookup and one string comparison, with no Docker container roundtrip.

Why the cookie is still HTTP-only:

- Browser JavaScript should not read the session token.

### `hasValidSession(token, config)`

Validates a session cookie.

What it does:

- Rejects non-string values.
- Compares the candidate cookie value with `config.sessionToken`.
- Uses constant-time comparison after checking length.

Why:

- `/check` is kept for compatibility and diagnostics.
- The normal nginx fast path checks the cookie locally and does not call this route.
- nginx only needs a `204` or `401` answer.

### `firstQueryValue(value)`

Normalizes a query value that may be a string or an array.

What it does:

- Returns the string directly when the query value is a string.
- Returns the first item when repeated query parameters produce an array.
- Returns `undefined` for everything else.

Why:

- `return_to` is only allowed to have one effective value.
- Repeated query parameters should not make redirect behavior ambiguous.

### `isAllowedReturnTo(value, config)`

Checks whether a post-login redirect target is safe.

What it requires:

- The value must start with `/`.
- The value must not start with `//`.
- The value must start with one of the configured protected route prefixes.

Why:

- Admin Gate must redirect back to local protected routes only.
- Full external URLs would create an open redirect.
- Returning only to configured protected prefixes keeps the gate aligned with nginx.
- Prefix matching is deliberately raw, not segment-aware: `/wp-admin` also matches `/wp-admin.jpg`, the same way nginx `location ^~ /wp-admin` does.

### `getSafeReturnTo(value, config)`

Chooses the redirect target used after successful code verification.

What it does:

- Reads the first query value.
- Accepts it only when `isAllowedReturnTo(...)` passes.
- Falls back to `config.adminPath` otherwise.

Why:

- The normal flow should return the browser to the originally requested protected path.
- Manual visits to the gate still need a deterministic fallback.

### `resetStoresForTests()`

Clears the in-memory code and attempt maps.

Why:

- Tests share a process.
- Clearing stores prevents one test's attempts or codes from affecting another test.

This function is for tests, not for production operations.

### `handleExpressError(err, req, res, next)`

Shared Express error handler.

What it does:

- Logs the error server-side.
- Returns a plain `500 Internal server error`.

Why:

- The public response should not leak stack traces.
- Server logs keep enough information for debugging.

### `createApp({ config, mailer, now, generateCode })`

Creates the Express application.

Startup configuration:

- `trust proxy` is enabled so Express respects proxy headers from nginx.
- EJS is used as the view engine.
- Views are read from `process.cwd()/views`.
- URL-encoded form parsing is enabled.
- Cookie parsing is enabled.
- Every response gets `Cache-Control: no-store`.

Why EJS:

- The UI is tiny.
- Server-rendered HTML avoids client-side app complexity.
- No frontend build step is needed.

Why inline CSS:

- The public screen should not expose an additional asset URL such as `/admin-gate/assets/styles.css`.
- The UI is small enough that inline CSS is maintainable.

Why `Cache-Control: no-store`:

- Gate pages and redirect states should not be cached by browsers or proxies.

## Express Routes

All gate routes live under `config.basePath`, which defaults to `/admin-gate`.

### `GET {basePath}`

Renders the first screen.

What happens:

1. Clears old temporary cookies:
   - `email_validated`
   - `current_email`
2. Stores a safe `return_to` cookie from the query string, or falls back to `adminPath`.
3. Renders `views/gate.ejs`.
4. Passes:
   - `basePath`
   - `locale`
   - localized messages `t`

Why:

- Starting a new flow should discard stale temporary state.
- The gate must know which protected URL to return to after the code is accepted.
- The first screen should be deterministic.

Note:

- `email_validated` is cleared for compatibility with the earlier implementation. The current code flow no longer relies on it.

### `POST {basePath}/request-code`

Accepts an email and sends a one-time code only when the email is allowed.

Validation:

- Request body must exist.
- `email` must be a string.
- IP must not exceed the rate limit.
- Email must be present in `emailWhitelist`.

Runtime flow:

1. Normalize email by trimming and lowercasing.
2. Check whether the normalized email exists in `emailWhitelist`.
3. Reject unknown emails with `403` before doing expensive work.
4. Generate a six-digit code with `crypto.randomInt(...)`.
5. Store `{ code, expiresAt }` in memory.
6. Send the code through the injected mailer.
7. If email sending fails, delete the stored code and return `500`.
8. Set the temporary `current_email` cookie.
9. Redirect to `{basePath}/enter-code`.

Why whitelist check comes before code generation and SMTP:

- Membership check against the in-memory allowlist is cheap.
- Code generation, state writes, and SMTP delivery are more expensive.
- Unknown emails should not trigger mail delivery or meaningful application work.
- Combined with nginx rate limits, this gives the public endpoint a strong cheap-first abuse barrier.

Why `crypto.randomInt(100000, 1000000)`:

- It produces a six-digit numeric code.
- It uses Node's cryptographic random source.
- The upper bound is exclusive, so `1000000` is correct.

Why `current_email` is a temporary cookie:

- The verify step should use the email from server-controlled flow state.
- The form does not need to submit the email again.

Why the cookie is scoped to `basePath`:

- Temporary flow state is only needed on gate routes.
- It should not be sent to the protected site route.

### `GET {basePath}/enter-code`

Renders the code entry screen.

What happens:

- Reads `current_email` from cookies.
- Redirects to `{basePath}` if the cookie is missing.
- Renders `views/enter-code.ejs` when present.

Why:

- Users should not reach the code screen without first requesting a code.
- Keeping this check simple avoids revealing extra state.

### `POST {basePath}/verify-code`

Checks the submitted one-time code.

Validation:

- `current_email` cookie must be present.
- Request body must contain a string `code`.
- IP must not exceed the rate limit.

Runtime flow:

1. Reads the code record for the email.
2. Rejects when no code exists.
3. Rejects when the code has expired.
4. Rejects when the submitted code does not match.
5. Deletes the used code.
6. Clears `current_email`.
7. Creates the opaque session token.
8. Sets the session cookie.
9. Redirects to `{basePath}/redirect`.

Why delete the code after success:

- The code is single-use.

Why the session cookie path is `config.adminCookiePath`:

- With one protected route, the browser sends it only to that prefix.
- With several protected routes, the browser needs a shared path, so the app uses `/`.
- It is still HTTP-only.

Why `sameSite: 'lax'`:

- It is a reasonable default for top-level navigation.
- It reduces accidental cross-site cookie sending without breaking normal use.

Why `secure: req.secure`:

- Local HTTP development keeps working.
- HTTPS deployments set secure cookies when Express sees the request as secure through proxy headers.

### `GET {basePath}/check`

Compatibility endpoint for nginx `auth_request` style deployments.

What happens:

- Reads the configured session cookie.
- Calls `hasValidSession(...)`.
- Returns:
  - `204 No Content` when valid
  - `401 Unauthorized` when missing or invalid

Why `204`:

- Custom `auth_request` deployments only need a success status.
- There is no response body to render.

Why `401`:

- Custom `auth_request` deployments can map it to a redirect through `error_page 401 =302 {basePath}?return_to=$uri`.
- The default nginx snippets do not call this endpoint on every protected request; they use `$admin_gate_has_session` instead.

### `GET {basePath}/redirect`

Intermediate redirect page after successful verification.

What happens:

- Renders `views/redirect.ejs`.
- The page redirects the browser to the saved `return_to` path when it is still safe.
- If `return_to` is missing or invalid, it falls back to `config.adminPath`, which is the first configured protected path.

Why not redirect directly from `POST /verify-code` to the protected path:

- The small intermediate page keeps UI feedback clear.
- It avoids resubmission prompts around form POST navigation.

### 404 Handler

Any unmatched route returns plain `404 Not found`.

Why:

- The service should not expose route details.
- There is no reason to render a branded error page.

### Error Handler

Unhandled Express errors are routed to `handleExpressError`.

Why:

- Stack traces stay out of public responses.
- Errors still reach server logs.

## Views

Views live in `views/`.

### `views/gate.ejs`

First screen.

Contains:

- neutral page title
- email field
- submit button
- inline CSS include
- tiny submit handler that disables the button and changes text to "Sending..."

Why:

- The UI gives enough instruction to a legitimate user.
- It avoids explaining what product or route is protected.
- Disabling the button prevents accidental double submission.

### `views/enter-code.ejs`

Code entry screen.

Contains:

- neutral code-sent heading
- email display
- one-time-code input
- submit button

Input choices:

- `inputmode="numeric"` helps mobile keyboards show numbers.
- `autocomplete="one-time-code"` lets compatible browsers/OSes suggest the emailed code.
- `maxlength="6"` and `pattern="[0-9]{6}"` match the generated code format.

### `views/redirect.ejs`

Post-verification redirect screen.

Contains:

- neutral success text
- minimal spinner
- escaped `data-return-to` attribute
- JavaScript redirect to the safe return target

Why:

- It gives a visible transition after a successful code.
- It keeps the final navigation client-side and simple.
- It avoids placing an unescaped redirect target directly inside JavaScript source.

### `views/partials/styles.ejs`

Inline stylesheet shared by all screens.

Why inline:

- Avoids a public CSS asset path that hints at the gate implementation.
- Keeps the whole public UI self-contained.
- The CSS is small enough to keep inline without creating a maintenance problem.

Design choices:

- Neutral light background.
- Single compact panel.
- 8px border radius.
- High-contrast text.
- Visible focus states.
- Mobile-safe layout with no horizontal overflow.
- Reduced-motion handling for the spinner.

## Nginx Integration

The default static turnkey include is `nginx/admin-gate.conf`.

The static base include for existing-location installs is `nginx/admin-gate-base.conf`.

The Ansible-rendered include is `ansible/templates/admin_gate.conf.j2`.

Important locations:

### Rate-limit zones

Static config:

```nginx
limit_req_zone $binary_remote_addr zone=admin_gate_email_code:10m rate=2r/m;
limit_req_zone $binary_remote_addr zone=admin_gate_verify_code:10m rate=10r/m;

map $cookie_admin_gate_session $admin_gate_has_session {
    default 0;
    "change_me_to_a_random_base64url_or_hex_value_32_chars_min" 1;
}
```

Purpose:

- Defines shared nginx memory zones for cheap per-IP throttling.
- Protects the email-code request endpoint from mail spam.
- Protects the code verification endpoint from brute-force noise.
- Defines the local cookie-token check used on every protected request.

Why this is a separate file:

- `limit_req_zone` and `map` are valid only in nginx `http` context.
- The main `admin-gate.conf` file is included inside the protected site's `server` block.
- Keeping zones in `nginx/admin-gate-limits.conf` avoids invalid nginx config and makes manual installation explicit.

### Email-code request location

```nginx
location = /admin-gate/request-code {
    limit_req zone=admin_gate_email_code burst=3 nodelay;
    limit_req_status 429;
    proxy_pass http://admin_gate/admin-gate/request-code;
}
```

Purpose:

- Applies a stricter nginx limit to requests that trigger email delivery.
- Uses an exact match so only this endpoint gets the mail-sending limit.

### Code verification location

```nginx
location = /admin-gate/verify-code {
    limit_req zone=admin_gate_verify_code burst=5 nodelay;
    limit_req_status 429;
    proxy_pass http://admin_gate/admin-gate/verify-code;
}
```

Purpose:

- Applies nginx throttling to code verification attempts.
- Keeps brute-force traffic away from application logic when possible.

Both limited locations explicitly return `429` instead of nginx's default `503`, so rate-limit events do not look like backend outages.

The Express app also has an in-memory attempt limiter. nginx limiting is still required because it is cheaper, sits closer to the public edge, and protects the mailer path before Node.js does meaningful work.

### Gate UI location

```nginx
location /admin-gate {
    proxy_pass http://admin_gate;
}
```

Purpose:

- Sends public gate UI requests to the Admin Gate container.

### Compatibility auth location

```nginx
location = /_admin_gate_auth {
    internal;
    proxy_pass http://admin_gate/admin-gate/check;
}
```

Purpose:

- Custom deployments can call this internally through `auth_request`.
- It is not directly available to public clients because of `internal`.
- Default snippets use `$admin_gate_has_session` instead, so protected requests do not hit the app container.

### Auth-only snippet

```nginx
if ($admin_gate_has_session = 0) {
    return 302 /admin-gate?return_to=$uri;
}
```

Purpose:

- Adds the gate cookie check to an existing nginx `location`.
- Lets nginx continue the normal handler when `$admin_gate_has_session` is `1`.
- Redirects unauthenticated users to the gate when `$admin_gate_has_session` is `0`.

This is the core integration model. Admin Gate does not need to proxy the protected application, and nginx does not need to call Admin Gate on every protected request.

Example with an existing route:

```nginx
location ^~ /wp-admin {
    include /etc/nginx/includes/admin_gate_auth.conf;

    try_files $uri $uri/ /index.php?$args;
}
```

The `include` checks the cookie. The rest of the location stays responsible for WordPress, PHP, static files, an upstream app, or whatever already served that route.

### Turnkey protected route location

```nginx
location ^~ /admin {
    if ($admin_gate_has_session = 0) {
        return 302 /admin-gate?return_to=$uri;
    }

    proxy_pass http://admin_backend;
}
```

Purpose:

- Protects the chosen route prefix.
- Redirects unauthenticated users to the gate.
- Proxies authenticated users to the configured HTTP next hop for the protected route.

This turnkey form is useful for a simple reverse-proxy deployment. For existing nginx locations, prefer the auth-only snippet so the current `proxy_pass`, `fastcgi_pass`, `try_files`, or other handler remains in place.

Why nginx-local cookie checks:

- The protected app does not need code changes.
- nginx already owns request routing.
- The gate remains a small email-code service.
- Protected requests are almost free after login: string comparison in nginx, no Docker container roundtrip.

The Ansible template can render several protected `location` blocks from `admin_gate_protected_paths`.

Set `admin_gate_render_protected_locations: false` to stop Ansible from rendering these turnkey protected locations. That is the right mode when the target server already has its own `location` blocks and only needs the auth-only snippet.

The Ansible playbook also installs `admin_gate_auth_snippet_path`, which defaults to `/etc/nginx/includes/admin_gate_auth.conf`, for existing-location integration.

WordPress example:

- protect `/wp-admin` for the dashboard area
- protect `/wp-login.php` for the direct login endpoint

Use both prefixes together:

```bash
ADMIN_PATHS=/wp-admin,/wp-login.php
```

Operational note: some public WordPress themes or plugins use `/wp-admin/admin-ajax.php`. If the public site needs it, add an explicit nginx exception for that endpoint before the protected include.

## Docker

The `Dockerfile` uses a multi-stage build.

Stages:

1. `deps`: installs dependencies with `npm ci`.
2. `build`: compiles TypeScript and prunes dev dependencies.
3. runtime: copies production dependencies, compiled JS, views, and `package.json`.

Why:

- Build tools stay out of the final image.
- The runtime image stays smaller and simpler.
- `npm ci` uses `package-lock.json` for repeatable installs.

The container runs:

```bash
node dist/src/server.js
```

## Ansible Deployment

The playbook is `ansible/admin-gate-nginx.yml`.

What it does:

1. Validates required secrets and settings.
2. Installs Docker packages when enabled.
3. Ensures Docker is running.
4. Creates the deploy directory.
5. Removes stale copied source directories.
6. Copies the Docker build source.
7. Writes `.env` from `admin_gate.env.j2`.
8. Builds a local Docker image.
9. Removes the old container if it exists.
10. Starts the new container.
11. Installs the nginx http-context include with rate-limit zones and the session-token `map`.
12. Installs the turnkey nginx include.
13. Installs the auth-only nginx snippet for existing locations.
14. Runs `nginx -t`.
15. Reloads nginx through a handler.

Why Docker CLI instead of an Ansible Docker collection:

- It avoids requiring an extra Ansible collection.
- It keeps the deployment path understandable on a minimal server.
- Docker CLI behavior is easy to debug manually.

Why build on the server:

- The repo is small.
- It avoids requiring a registry for first deployments.
- It keeps the deployment path usable for small teams and private infrastructure.

Tradeoff:

- Larger projects may prefer CI-built images and registry pulls.
- That can be added later without changing the core app.

## Tests

Tests live in `test/`.

### `test/config.test.ts`

Covers:

- required environment variables
- default values
- integer validation
- boolean validation
- locale validation
- path normalization
- whitelist parsing

Why:

- Bad config should fail at startup.

### `test/app.test.ts`

Covers:

- rendering English and Russian gate screens
- malformed requests
- whitelist rejection
- code request flow
- default code generation
- missing temporary cookie handling
- mailer failure cleanup
- rate limiting
- invalid and expired codes
- session cookie creation
- custom protected path behavior
- `/check` valid/invalid responses
- redirect screen
- 404 handling
- error handler behavior
- IP fallback behavior

Why:

- The Express app is the security-sensitive part of this project.
- Tests exercise the flow without real SMTP or nginx.

### `test/mailer.test.ts`

Covers:

- Nodemailer payload for English emails
- Nodemailer payload for Russian emails

Why:

- Email copy and recipient wiring are easy to regress.
- SMTP itself is mocked because external delivery is not a unit test concern.

### `test/i18n.test.ts`

Covers:

- dynamic English messages
- dynamic Russian messages

Why:

- Locale files contain functions, not only static strings.

## Operational Boundaries

Admin Gate is deliberately not a complete security platform.

It does not replace:

- the protected application's own authentication
- authorization and roles
- audit logs
- vulnerability management
- WAF/DDoS/bot-management systems
- centralized monitoring

It does provide:

- a cheap extra gate before sensitive routes
- a practical brake against anonymous brute-force traffic
- a self-hosted email-code layer that can be deployed with nginx and Docker

That tradeoff is intentional. The project optimizes for small operational surface area and direct production usefulness over broad enterprise security scope.
