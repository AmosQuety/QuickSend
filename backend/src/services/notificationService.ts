import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../lib/errors";
import { logger } from "../lib/logger";
import { notificationsRepo, subscribersRepo, templatesRepo } from "../db/repositories";
import { CHANNELS, PRIORITIES, type Application, type Channel, type NotificationRow } from "../types";
import { getQueue } from "./queue";

export const triggerSchema = z
  .object({
    event: z.string().trim().min(1).max(120),
    recipient_id: z.string().trim().min(1).max(255),
    /** One channel, or several with `channels`. If both are left out, every channel with an active template is used. */
    channel: z.enum(CHANNELS).optional(),
    channels: z.array(z.enum(CHANNELS)).min(1).max(4).optional(),
    priority: z.enum(PRIORITIES).default("transactional"),
    /** Idempotency key: sending the same request_id again returns the original notifications. */
    request_id: z.string().trim().min(1).max(255).optional(),
    data: z.record(z.string(), z.unknown()).default({}),
    /** Optional contact details, saved on the subscriber so later triggers can omit them. */
    recipient: z
      .object({
        email: z.string().email().optional(),
        phone_number: z.string().min(5).max(20).optional(),
        push_tokens: z.array(z.string().min(1)).max(20).optional(),
        preferred_language: z.string().min(2).max(10).optional()
      })
      .optional()
  })
  .strict();

export type TriggerInput = z.infer<typeof triggerSchema>;

export type TriggerResult = {
  duplicate: boolean;
  notifications: NotificationRow[];
};

async function resolveChannels(application: Application, input: TriggerInput): Promise<Channel[]> {
  if (input.channels) return [...new Set(input.channels)];
  if (input.channel) return [input.channel];

  const templates = await templatesRepo.findActive(application.id, input.event);
  const channels = [...new Set(templates.map((t) => t.channel))];
  if (channels.length === 0) {
    throw new HttpError(
      422,
      `No active templates for event "${input.event}". Create a template for it, or pass "channel" in the request.`
    );
  }
  return channels;
}

export async function triggerNotification(application: Application, input: TriggerInput): Promise<TriggerResult> {
  // 1. Idempotency: the same request_id returns what was created the first time.
  if (input.request_id) {
    const existing = await notificationsRepo.findByRequestId(application.id, input.request_id);
    if (existing.length > 0) return { duplicate: true, notifications: existing };
  }

  const channels = await resolveChannels(application, input);

  // 2. Save contact details given inline.
  if (input.recipient && Object.keys(input.recipient).length > 0) {
    await subscribersRepo.upsert(application.id, input.recipient_id, input.recipient);
  }

  // 3. One notification row per channel.
  const created: NotificationRow[] = [];
  for (const channel of channels) {
    try {
      const row = await notificationsRepo.insert({
        id: `notif_${randomUUID()}`,
        application_id: application.id,
        event_name: input.event,
        recipient_id: input.recipient_id,
        channel,
        priority: input.priority,
        status: "queued",
        request_id: input.request_id ?? null,
        data: input.data,
        metadata: {},
        retry_count: 0
      });
      created.push(row);
    } catch (error) {
      // Two identical requests raced: the unique index caught the second one.
      if (input.request_id && /duplicate key|unique/i.test(String((error as Error).message))) {
        const existing = await notificationsRepo.findByRequestId(application.id, input.request_id);
        if (existing.length > 0) return { duplicate: true, notifications: existing };
      }
      throw error;
    }
  }

  // 4. Hand them to the workers.
  const queue = getQueue();
  for (const row of created) {
    try {
      await queue.publish({ notification_id: row.id, priority: row.priority, attempt: 0 });
    } catch (error) {
      logger.error({ err: error, notificationId: row.id }, "Failed to queue notification");
      await notificationsRepo.update(row.id, {
        status: "failed",
        metadata: { ...row.metadata, error: "Queue unavailable when the notification was triggered" }
      });
      row.status = "failed";
      throw new HttpError(503, "Notification saved but the queue is unavailable. Retry it from the dashboard.", {
        notification_id: row.id
      });
    }
  }

  return { duplicate: false, notifications: created };
}

/** Put a failed notification back on the queue (from the dashboard). */
export async function requeueNotification(notification: NotificationRow): Promise<void> {
  if (!["failed", "skipped"].includes(notification.status)) {
    throw new HttpError(409, `Only failed or skipped notifications can be retried (this one is ${notification.status})`);
  }
  await notificationsRepo.update(notification.id, { status: "queued", retry_count: 0 });
  await getQueue().publish({ notification_id: notification.id, priority: notification.priority, attempt: 0 });
}
