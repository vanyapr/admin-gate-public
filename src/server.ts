import { createApp } from './app';
import { loadConfig } from './config';
import { createMailer } from './mailer';

/**
 * Process entrypoint.
 *
 * Startup is deliberately linear: parse and validate environment config, create
 * the SMTP mailer, build the Express app, then bind the HTTP port. Keeping this
 * file thin means the operational wiring is obvious, while the testable request
 * logic remains in `app.ts`.
 */
const config = loadConfig();
const app = createApp({
  config,
  mailer: createMailer(config)
});

/**
 * Bind the local HTTP server used by nginx.
 *
 * Admin Gate is expected to listen on a local interface or Docker-published
 * loopback port, with nginx owning the public TLS/server-name layer. The log is
 * for operators only; the public UI intentionally avoids exposing product or
 * protection details.
 */
app.listen(config.port, () => {
  console.log(`Admin Gate is listening on http://localhost:${config.port}${config.basePath}`);
});
