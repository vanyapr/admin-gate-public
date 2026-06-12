import { createApp } from './app';
import { loadConfig } from './config';
import { createMailer } from './mailer';

const config = loadConfig();
const app = createApp({
  config,
  mailer: createMailer(config)
});

app.listen(config.port, () => {
  console.log(`Admin Gate is listening on http://localhost:${config.port}${config.basePath}`);
});
