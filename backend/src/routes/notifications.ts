import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { notFound } from "../lib/errors";
import { pageMeta, paginationSchema } from "../lib/pagination";
import { deliveriesRepo, notificationsRepo } from "../db/repositories";
import { authenticateTenant } from "../middlewares/auth";
import { rateLimiter } from "../middlewares/rateLimiter";
import { requeueNotification, triggerNotification, triggerSchema } from "../services/notificationService";
import { CHANNELS } from "../types";

const router = Router();

router.use(authenticateTenant);

export const notificationFilterSchema = z.object({
  status: z.enum(["queued", "processing", "retrying", "sent", "skipped", "failed"]).optional(),
  channel: z.enum(CHANNELS).optional(),
  event_name: z.string().optional(),
  recipient_id: z.string().optional(),
  since: z.string().datetime({ offset: true }).optional()
});

// POST /api/v1/notifications/trigger
router.post(
  "/trigger",
  rateLimiter,
  asyncHandler(async (req, res) => {
    const input = triggerSchema.parse(req.body);
    const result = await triggerNotification(req.tenant!, input);

    res.status(result.duplicate ? 200 : 202).json({
      notification_id: result.notifications[0]?.id,
      status: result.notifications[0]?.status,
      duplicate: result.duplicate,
      notifications: result.notifications.map((n) => ({ id: n.id, channel: n.channel, status: n.status }))
    });
  })
);

// GET /api/v1/notifications
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { limit, offset } = paginationSchema.parse(req.query);
    const filters = notificationFilterSchema.parse(req.query);
    const { rows, total } = await notificationsRepo.list(req.tenant!.id, filters, limit, offset);
    res.json({ data: rows, pagination: pageMeta(total, limit, offset) });
  })
);

// GET /api/v1/notifications/:id  (includes the delivery timeline)
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const notification = await notificationsRepo.findById(String(req.params.id), req.tenant!.id);
    if (!notification) throw notFound("Notification not found");
    const timeline = await deliveriesRepo.forNotification(notification.id);
    res.json({ ...notification, timeline });
  })
);

// POST /api/v1/notifications/:id/retry
router.post(
  "/:id/retry",
  asyncHandler(async (req, res) => {
    const notification = await notificationsRepo.findById(String(req.params.id), req.tenant!.id);
    if (!notification) throw notFound("Notification not found");
    await requeueNotification(notification);
    res.status(202).json({ notification_id: notification.id, status: "queued" });
  })
);

export default router;
