import { retryDelayMs } from "../lib/backoff";
import { logger } from "../lib/logger";
import {
  deliveriesRepo,
  notificationsRepo,
  subscribersRepo,
  templatesRepo
} from "../db/repositories";
import type { Channel, NotificationRow, QueueMessage, ResolvedRecipient, Subscriber } from "../types";
import { getProviders, type ProviderRegistry } from "./dispatcher";
import { isChannelEnabled } from "./preferenceService";
import { getQueue, type QueueDriver } from "./queue";
import { fallbackMessage, renderTemplate, selectTemplate, TemplateRenderError, type RenderedMessage } from "./templateService";

export type ProcessorDeps = {
  notifications: Pick<typeof notificationsRepo, "findById" | "update">;
  deliveries: Pick<typeof deliveriesRepo, "record">;
  subscribers: Pick<typeof subscribersRepo, "find">;
  templates: Pick<typeof templatesRepo, "findActive">;
  isChannelEnabled: typeof isChannelEnabled;
  providers: ProviderRegistry;
  queue: QueueDriver;
  maxRetries: number;
};

export function defaultDeps(maxRetries: number): ProcessorDeps {
  return {
    notifications: notificationsRepo,
    deliveries: deliveriesRepo,
    subscribers: subscribersRepo,
    templates: templatesRepo,
    isChannelEnabled,
    providers: getProviders(),
    queue: getQueue(),
    maxRetries
  };
}

/** A failure that retrying won't fix (missing address, missing template, bad template). */
class PermanentFailure extends Error {}

const FINAL_STATUSES = new Set(["sent", "skipped", "failed"]);

export function resolveRecipient(
  channel: Channel,
  notification: Pick<NotificationRow, "recipient_id">,
  subscriber: Subscriber | null
): ResolvedRecipient {
  const subscriberId = notification.recipient_id;
  switch (channel) {
    case "inapp":
      return { subscriberId, address: subscriberId };
    case "email":
      if (!subscriber?.email) throw new PermanentFailure(`Subscriber "${subscriberId}" has no email address`);
      return { subscriberId, address: subscriber.email };
    case "sms":
      if (!subscriber?.phone_number) throw new PermanentFailure(`Subscriber "${subscriberId}" has no phone number`);
      return { subscriberId, address: subscriber.phone_number };
    case "push":
      if (!subscriber?.push_tokens?.length) throw new PermanentFailure(`Subscriber "${subscriberId}" has no push tokens`);
      return { subscriberId, address: subscriber.push_tokens };
  }
}

async function buildMessage(
  deps: ProcessorDeps,
  notification: NotificationRow,
  subscriber: Subscriber | null
): Promise<RenderedMessage> {
  const templates = await deps.templates.findActive(notification.application_id, notification.event_name, notification.channel);
  const template = selectTemplate(templates, subscriber?.preferred_language);

  if (template) {
    try {
      return await renderTemplate(
        template,
        {
          ...notification.data,
          subscriber: subscriber
            ? { id: subscriber.external_id, email: subscriber.email, phone_number: subscriber.phone_number, ...subscriber.metadata }
            : { id: notification.recipient_id }
        },
        notification.channel
      );
    } catch (error) {
      if (error instanceof TemplateRenderError) throw new PermanentFailure(`Template error: ${error.message}`);
      throw error;
    }
  }

  const fallback = fallbackMessage(notification.data);
  if (fallback) return fallback;

  throw new PermanentFailure(
    `No active ${notification.channel} template for "${notification.event_name}" and no data.message to send instead`
  );
}

/**
 * Processes one queued notification. Never throws for delivery problems:
 * those become retries or a final "failed" status. It only throws when the
 * database itself is unreachable, which the queue turns into a dead letter.
 */
export async function processNotification(message: QueueMessage, deps: ProcessorDeps): Promise<void> {
  const notification = await deps.notifications.findById(message.notification_id);
  if (!notification) {
    logger.warn({ notificationId: message.notification_id }, "Queued notification no longer exists, dropping");
    return;
  }

  // A redelivered message for work that already finished: nothing to do.
  if (FINAL_STATUSES.has(notification.status)) return;

  const attempt = message.attempt ?? 0;
  const log = logger.child({ notificationId: notification.id, channel: notification.channel, attempt });

  // Preferences are checked at send time.
  const enabled = await deps.isChannelEnabled(
    notification.application_id,
    notification.recipient_id,
    notification.event_name,
    notification.channel
  );
  if (!enabled) {
    await deps.notifications.update(notification.id, {
      status: "skipped",
      metadata: { ...notification.metadata, reason: "disabled_by_subscriber" }
    });
    await deps.deliveries.record({
      notification_id: notification.id,
      provider_name: "preferences",
      delivery_status: "skipped",
      provider_message_id: null,
      error: "Channel turned off by the subscriber",
      attempt: attempt + 1
    });
    log.info("Skipped: channel turned off by the subscriber");
    return;
  }

  const provider = deps.providers.get(notification.channel);
  let providerCalled = false;

  try {
    if (!provider) throw new PermanentFailure(`No provider configured for channel "${notification.channel}"`);

    // In-app needs no contact details, so a subscriber lookup failure must not block it.
    const subscriber =
      notification.channel === "inapp"
        ? await deps.subscribers.find(notification.application_id, notification.recipient_id).catch(() => null)
        : await deps.subscribers.find(notification.application_id, notification.recipient_id);
    const recipient = resolveRecipient(notification.channel, notification, subscriber);
    const rendered = await buildMessage(deps, notification, subscriber);

    await deps.notifications.update(notification.id, {
      status: "processing",
      retry_count: attempt,
      rendered_subject: rendered.subject ?? null,
      rendered_body: rendered.body
    });

    providerCalled = true;
    const result = await provider.send(recipient, {
      notificationId: notification.id,
      applicationId: notification.application_id,
      event: notification.event_name,
      subject: rendered.subject,
      body: rendered.body,
      isHtml: rendered.isHtml,
      data: notification.data
    });

    await deps.deliveries.record({
      notification_id: notification.id,
      provider_name: provider.name,
      delivery_status: result.success ? "sent" : "failed",
      provider_message_id: result.messageId ?? null,
      error: result.success ? null : result.error ?? "Unknown provider error",
      attempt: attempt + 1
    });

    if (result.success) {
      await deps.notifications.update(notification.id, {
        status: "sent",
        sent_at: new Date().toISOString(),
        metadata: { ...notification.metadata, provider: provider.name, provider_message_id: result.messageId ?? null }
      });
      log.info({ provider: provider.name }, "Notification sent");
      return;
    }

    if (!result.retryable) throw new PermanentFailure(result.error ?? "Provider rejected the message");
    throw new Error(result.error ?? "Provider failed to send");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const permanent = error instanceof PermanentFailure;

    // Failures before the provider call (address, template) still belong on the timeline.
    if (!providerCalled) {
      await deps.deliveries.record({
        notification_id: notification.id,
        provider_name: provider?.name ?? "none",
        delivery_status: "failed",
        provider_message_id: null,
        error: reason,
        attempt: attempt + 1
      });
    }

    if (!permanent && attempt < deps.maxRetries) {
      const nextAttempt = attempt + 1;
      const delay = retryDelayMs(nextAttempt);
      await deps.notifications.update(notification.id, {
        status: "retrying",
        retry_count: nextAttempt,
        metadata: { ...notification.metadata, last_error: reason, next_retry_at: new Date(Date.now() + delay).toISOString() }
      });
      await deps.queue.publish({ notification_id: notification.id, priority: notification.priority, attempt: nextAttempt }, delay);
      log.warn({ reason, nextAttempt, delayMs: delay }, "Delivery failed, retry scheduled");
      return;
    }

    await deps.notifications.update(notification.id, {
      status: "failed",
      metadata: { ...notification.metadata, error: reason, permanent }
    });
    await deps.queue.publishDeadLetter(message, reason);
    log.error({ reason, permanent }, "Delivery failed for good, moved to the dead letter queue");
  }
}
