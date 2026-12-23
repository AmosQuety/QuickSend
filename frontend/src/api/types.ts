export type Channel = "email" | "sms" | "push" | "inapp";
export type Priority = "immediate" | "transactional" | "batch";
export type NotificationStatus = "queued" | "processing" | "retrying" | "sent" | "skipped" | "failed";

export const CHANNELS: Channel[] = ["email", "sms", "push", "inapp"];
export const STATUSES: NotificationStatus[] = ["queued", "processing", "retrying", "sent", "skipped", "failed"];

export interface Application {
  id: string;
  name: string;
  type: "web" | "mobile" | "backend" | "other";
  api_key_prefix: string | null;
  rate_limit: number;
  is_active: boolean;
  created_at: string;
}

export interface ApplicationWithKey extends Application {
  api_key: string;
}

export interface Notification {
  id: string;
  application_id: string;
  event_name: string;
  recipient_id: string;
  channel: Channel;
  priority: Priority;
  status: NotificationStatus;
  request_id: string | null;
  data: Record<string, unknown>;
  metadata: Record<string, unknown>;
  retry_count: number;
  rendered_subject: string | null;
  rendered_body: string | null;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
}

export interface Delivery {
  id: string;
  provider_name: string;
  delivery_status: string;
  provider_message_id: string | null;
  error: string | null;
  attempt: number;
  created_at: string;
}

export interface NotificationDetail extends Notification {
  timeline: Delivery[];
}

export interface Page<T> {
  data: T[];
  pagination: { total: number; limit: number; offset: number; has_more: boolean };
}

export interface Template {
  id: string;
  event_name: string;
  channel: Channel;
  language: string;
  subject: string | null;
  template_content: string;
  version: number;
  is_active: boolean;
  created_at: string;
}

export interface Subscriber {
  id: string;
  external_id: string;
  email: string | null;
  phone_number: string | null;
  push_tokens: string[];
  preferred_language: string;
  created_at: string;
}

export interface Stats {
  days: number;
  total: number;
  by_status: Partial<Record<NotificationStatus, number>>;
  by_channel: Partial<Record<Channel, number>>;
  delivery_rate: number | null;
  failure_rate: number | null;
  daily: Array<{ date: string; total: number; sent: number; failed: number }>;
}

export interface HealthStatus {
  status: "ok" | "degraded";
  timestamp: string;
  services: { database: string; cache: string; queue: string };
  drivers: { cache: string; queue: string };
  providers: Record<string, string>;
}

export interface TriggerResponse {
  notification_id: string;
  status: NotificationStatus;
  duplicate: boolean;
  notifications: Array<{ id: string; channel: Channel; status: NotificationStatus }>;
}
