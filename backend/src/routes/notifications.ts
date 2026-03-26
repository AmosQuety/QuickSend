import { Router } from "express";
import { z } from "zod";

import { getNotificationById, queueNotification } from "../services/notificationService";
import { rateLimiter } from "../middlewares/rateLimiter";
import { supabase } from "../services/supabase";

const router = Router();

const apiKeySchema = z.string().min(8).startsWith("app_");

const triggerSchema = z.object({
  event: z.string().min(1),
  recipient_id: z.string().min(1),
  channel: z.enum(["email", "sms", "push", "inapp"]).default("email"),
  priority: z.enum(["immediate", "transactional", "batch"]),
  request_id: z.string().min(1).optional(),
  data: z.record(z.string(), z.unknown())
});

router.post("/trigger", rateLimiter, async (req, res) => {
  const apiKeyParse = apiKeySchema.safeParse(req.header("x-api-key"));

  if (!apiKeyParse.success) {
    return res.status(401).json({ error: "Missing or invalid x-api-key header" });
  }

  const payloadParse = triggerSchema.safeParse(req.body);

  if (!payloadParse.success) {
    return res.status(400).json({
      error: "Invalid trigger payload",
      issues: payloadParse.error.issues
    });
  }

  try {
    const queued = await queueNotification(apiKeyParse.data, payloadParse.data);
    return res.status(202).json({
      notification_id: queued.id,
      status: queued.status
    });
  } catch (error: any) {
    if (error.message === "Invalid application key") {
      return res.status(401).json({ error: error.message });
    }
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/v1/notifications - List all notifications
router.get("/", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("notifications")
      .select(`
        *,
        applications (
          name
        )
      `)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;
    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const notification = await getNotificationById(req.params.id);

    if (!notification) {
      return res.status(404).json({ error: "Notification not found" });
    }

    return res.status(200).json(notification);
  } catch (error) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
