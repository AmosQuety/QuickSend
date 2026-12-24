/**
 * Runs the notification worker on its own, without the HTTP API. Use it to
 * scale sending separately: set RUN_WORKER_IN_API=false on the API and run
 * `npm run worker` (or `node dist/worker.js`) as many times as needed.
 * With REDIS_URL set, in-app messages still reach browsers connected to the API.
 */
import { logger } from "./lib/logger";
import { getQueue } from "./services/queue";
import { startWorker } from "./services/worker";

startWorker().catch((err) => {
  logger.fatal({ err }, "Worker failed to start");
  process.exit(1);
});

const stop = async () => {
  await getQueue().close().catch(() => undefined);
  process.exit(0);
};
process.on("SIGTERM", () => void stop());
process.on("SIGINT", () => void stop());
