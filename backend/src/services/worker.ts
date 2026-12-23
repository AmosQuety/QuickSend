import { env } from "../config/env";
import { logger } from "../lib/logger";
import { defaultDeps, processNotification } from "./processor";
import { getQueue } from "./queue";

export async function startWorker(): Promise<void> {
  const deps = defaultDeps(env.MAX_RETRIES);
  await getQueue().consume((message) => processNotification(message, deps));
  logger.info({ queue: getQueue().kind, providers: deps.providers.describe() }, "Notification worker started");
}
