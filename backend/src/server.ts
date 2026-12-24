import http from "node:http";
import app, { corsOrigins } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { closeRealtime, attachRealtime } from "./services/realtime";
import { getQueue } from "./services/queue";
import { startWorker } from "./services/worker";

const server = http.createServer(app);
attachRealtime(server, corsOrigins());

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "QuickSend API listening");

  if (env.RUN_WORKER_IN_API) {
    startWorker().catch((err) => {
      logger.error({ err }, "Failed to start the notification worker; triggers will queue until it can connect");
    });
  }
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Shutting down");
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close();
  await closeRealtime().catch(() => undefined);
  await getQueue().close().catch(() => undefined);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
