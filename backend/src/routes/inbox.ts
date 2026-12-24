import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { pageMeta, paginationSchema } from "../lib/pagination";
import { notificationsRepo } from "../db/repositories";
import { authenticateSubscriberOrTenant } from "../middlewares/auth";

/**
 * The in-app inbox. Callable from an end user's browser with a subscriber
 * token (`x-subscriber-token`), or from the application's backend with its API key.
 */
const router = Router();

const toInboxItem = (n: Awaited<ReturnType<typeof notificationsRepo.inbox>>["rows"][number]) => ({
  id: n.id,
  event: n.event_name,
  subject: n.rendered_subject,
  body: n.rendered_body ?? (typeof n.data.message === "string" ? n.data.message : null),
  data: n.data,
  read: n.read_at !== null,
  read_at: n.read_at,
  created_at: n.created_at
});

// GET /api/v1/inbox/:userId?unread=true&limit=20&offset=0
router.get(
  "/:userId",
  authenticateSubscriberOrTenant,
  asyncHandler(async (req, res) => {
    const { limit, offset } = paginationSchema.parse(req.query);
    const unreadOnly = z.enum(["true", "false"]).optional().parse(req.query.unread) === "true";
    const { rows, total, unread } = await notificationsRepo.inbox(req.tenant!.id, String(req.params.userId), {
      limit,
      offset,
      unreadOnly
    });
    res.json({ notifications: rows.map(toInboxItem), unread_count: unread, pagination: pageMeta(total, limit, offset) });
  })
);

// POST /api/v1/inbox/:userId/read   body: { "ids": ["notif_..."] } or { "all": true }
router.post(
  "/:userId/read",
  authenticateSubscriberOrTenant,
  asyncHandler(async (req, res) => {
    const body = z
      .union([z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }), z.object({ all: z.literal(true) })])
      .parse(req.body ?? {});
    const updated = await notificationsRepo.markRead(
      req.tenant!.id,
      String(req.params.userId),
      "ids" in body ? body.ids : "all"
    );
    res.json({ updated });
  })
);

// PATCH /api/v1/inbox/:userId/:id/read
router.patch(
  "/:userId/:id/read",
  authenticateSubscriberOrTenant,
  asyncHandler(async (req, res) => {
    const updated = await notificationsRepo.markRead(req.tenant!.id, String(req.params.userId), [String(req.params.id)]);
    res.json({ updated });
  })
);

export default router;
