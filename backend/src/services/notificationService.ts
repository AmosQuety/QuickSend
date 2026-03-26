import { randomUUID } from "node:crypto";
import { supabase } from "./supabase";
import { getQueueChannel } from "./queue";
import type { NotificationRecord, TriggerNotificationRequest } from "../types/notification";

export async function queueNotification(applicationKey: string, payload: TriggerNotificationRequest): Promise<NotificationRecord> {
  // 1. Validate Application
  const { data: app, error: appError } = await supabase
    .from("applications")
    .select("id")
    .eq("api_key", applicationKey)
    .single();

  if (appError || !app) {
    throw new Error("Invalid application key");
  }

  // 2. Idempotency Check (Database Level)
  if (payload.request_id) {
    const { data: existing } = await supabase
      .from("notifications")
      .select("*")
      .eq("request_id", payload.request_id)
      .single();

    if (existing) {
      return {
        id: existing.id,
        applicationKey,
        event: payload.event,
        recipientId: existing.recipient_id,
        priority: existing.priority,
        requestId: existing.request_id,
        data: existing.data,
        status: existing.status,
        createdAt: existing.created_at,
        channel: existing.channel
      };
    }
  }

  // 3. Persist to Database
  const notificationId = `notif_${randomUUID()}`;
  const { data: created, error: insertError } = await supabase
    .from("notifications")
    .insert({
      id: notificationId,
      application_id: app.id,
      event_name: payload.event,
      recipient_id: payload.recipient_id,
      channel: payload.channel,
      priority: payload.priority,
      request_id: payload.request_id,
      data: payload.data,
      status: "queued"
    })
    .select()
    .single();

  if (insertError || !created) {
    throw new Error(`Failed to persist notification: ${insertError?.message}`);
  }

  // 4. Publish to Queue
  const channel = await getQueueChannel();
  const queueName = `notifications.${payload.priority}`;
  
  await channel.assertQueue(queueName, { durable: true });
  channel.sendToQueue(queueName, Buffer.from(JSON.stringify({
    notification_id: created.id,
    priority: created.priority
  })), { persistent: true });

  return {
    id: created.id,
    applicationKey,
    event: created.event_name,
    recipientId: created.recipient_id,
    priority: created.priority,
    requestId: created.request_id,
    data: created.data,
    status: created.status,
    createdAt: created.created_at,
    channel: created.channel
  };
}

export async function getNotificationById(id: string): Promise<NotificationRecord | undefined> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) return undefined;

  return {
    id: data.id,
    applicationKey: "", // Not stored directly as key in notifications table
    event: data.event_name,
    recipientId: data.recipient_id,
    priority: data.priority,
    requestId: data.request_id,
    data: data.data,
    status: data.status,
    createdAt: data.created_at,
    channel: data.channel
  };
}
