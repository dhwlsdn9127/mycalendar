import { app } from "./app.ts";
import { config } from "./config.ts";
import { logger } from "./lib/logger.ts";

app.listen(config.PORT, (err?: Error) => {
  if (err) {
    logger.error({ err }, "listen failed");
    process.exit(1);
  }
  logger.info({ port: config.PORT }, "server listening");
});
