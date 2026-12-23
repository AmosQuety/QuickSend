import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { pageMeta, paginationSchema } from "../lib/pagination";
import { notificationsRepo } from "../db/repositories";
import { requireAdmin } from "../middlewares/auth";
import { notificationFilterSchema } from "./notifications";
import type { NotificationRow } from "../types";

/** Read-only views across every application, for the dashboard. */
const router = Router();
router.use(requireAdmin);

const scopeSchema = z.object({ application_id: z.string().uuid().optional() });

export function summarise(rows: Array<Pick<NotificationRow, "status" | "channel" | "created_at">>, days: number, now = new Date()) {
  const byStatus: Record<string, number> = {};
  const byChannel: Record<string, number> = {};
  const dailyMap = new Map<string, { date: string; total: number; sent: number; failed: number }>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, total: 0, sent: 0, failed: 0 });
  }

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    byChannel[row.channel] = (byChannel[row.channel] ?? 0) + 1;
    const day = dailyMap.get(row.created_at.slice(0, 10));
    if (day) {
      day.total += 1;
      if (row.status === "sent") day.sent += 1;
      if (row.status === "failed") day.failed += 1;
    }
  }

  const total = rows.length;
  const sent = byStatus.sent ?? 0;
  const failed = byStatus.failed ?? 0;
  const finished = sent + failed;

  return {
    total,
    by_status: byStatus,
    by_channel: byChannel,
    delivery_rate: finished > 0 ? Number(((sent / finished) * 100).toFixed(1)) : null,
    failure_rate: finished > 0 ? Number(((failed / finished) * 100).toFixed(1)) : null,
    daily: [...dailyMap.values()]
  };
}

// GET /api/v1/admin/stats?days=7&application_id=
router.get(
  "/stats",
  asyncHandler(async (req, res) => {
    const { application_id } = scopeSchema.parse(req.query);
    const days = z.coerce.number().int().min(1).max(90).default(7).parse(req.query.days);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    since.setUTCHours(0, 0, 0, 0);
    const rows = await notificationsRepo.statsRows(application_id, since.toISOString());
    res.json({ days, since: since.toISOString(), ...summarise(rows, days) });
  })
);

// GET /api/v1/admin/notifications?application_id=&status=&channel=...
router.get(
  "/notifications",
  asyncHandler(async (req, res) => {
    const { application_id } = scopeSchema.parse(req.query);
    const { limit, offset } = paginationSchema.parse(req.query);
    const filters = notificationFilterSchema.parse(req.query);
    const { rows, total } = await notificationsRepo.list(application_id, filters, limit, offset);
    res.json({ data: rows, pagination: pageMeta(total, limit, offset) });
  })
);

export default router;
