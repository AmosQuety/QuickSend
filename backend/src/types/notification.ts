export type NotificationPriority = "immediate" | "transactional" | "batch";

export type TriggerNotificationRequest = {
  event: string;
  recipient_id: string;
  channel: "email" | "sms" | "push" | "inapp";
  priority: NotificationPriority;
  request_id?: string;
  data: Record<string, unknown>;
};

export type NotificationRecord = {
  id: string;
  applicationKey: string;
  event: string;
  recipientId: string;
  priority: NotificationPriority;
  requestId?: string;
  data: Record<string, unknown>;
  status: "queued" | "processing" | "sent" | "failed";
  createdAt: string;
  channel: string;
};
