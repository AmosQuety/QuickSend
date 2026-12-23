import { Router } from "express";
import { healthRepo } from "../db/repositories";
import { store } from "../services/cache";
import { getProviders } from "../services/dispatcher";
import { getQueue } from "../services/queue";

const router = Router();

const withTimeout = <T>(promise: Promise<T>, ms: number, fallback: T) =>
  Promise.race([promise.catch(() => fallback), new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

router.get("/health", async (_req, res) => {
  const [database, cache, queue] = await Promise.all([
    withTimeout(healthRepo.ping(), 3000, false),
    withTimeout(store.ping(), 3000, false),
    withTimeout(getQueue().ping(), 3000, false)
  ]);

  const services = {
    database: database ? "ok" : "error",
    cache: cache ? "ok" : "error",
    queue: queue ? "ok" : "error"
  };
  const healthy = Object.values(services).every((s) => s === "ok");

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    services,
    drivers: { cache: store.kind, queue: getQueue().kind },
    providers: getProviders().describe()
  });
});

export default router;
