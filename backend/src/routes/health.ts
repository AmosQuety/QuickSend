import { Router } from "express";
import { redis } from "../services/cache";
import { getQueueChannel } from "../services/queue";
import { supabase } from "../services/supabase";

const router = Router();

router.get("/health", async (req, res) => {
  const health = {
    status: "ok",
    timestamp: new Date().toISOString(),
    services: {
      database: "unknown",
      redis: "unknown",
      rabbitmq: "unknown"
    }
  };

  try {
    // Check Supabase
    const { error: dbError } = await supabase.from("applications").select("count", { count: 'exact', head: true });
    health.services.database = dbError ? "error" : "ok";

    // Check Redis
    const redisPing = await redis.ping();
    health.services.redis = redisPing === "PONG" ? "ok" : "error";

    // Check RabbitMQ
    const channel = await getQueueChannel();
    health.services.rabbitmq = channel ? "ok" : "error";

    const isAllOk = Object.values(health.services).every(s => s === "ok");
    res.status(isAllOk ? 200 : 503).json(health);
  } catch (error) {
    res.status(500).json({ ...health, status: "error", error: (error as any).message });
  }
});

export default router;
