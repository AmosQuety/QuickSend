export const CHANNELS = ["email", "sms", "push", "inapp"] as const;
export type Channel = (typeof CHANNELS)[number];

export const PRIORITIES = ["immediate", "transactional", "batch"] as const;
export type NotificationPriority = (typeof PRIORITIES)[number];

export type NotificationStatus =
  | "queued"
  | "processing"
  | "retrying"
  | "sent"
  | "skipped"
  | "failed";

export type Application = {
  id: string;
  name: string;
  type: string;
  api_key_prefix: string | null;
  rate_limit: number;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
};

export type Subscriber = {
  id: string;
  application_id: string;
  external_id: string;
  email: string | null;
  phone_number: string | null;
  push_tokens: string[];
  preferred_language: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type Template = {
  id: string;
  application_id: string | null;
  event_name: string;
  channel: Channel;
  language: string;
  subject: string | null;
  template_content: string;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
};

export type NotificationRow = {
  id: string;
  application_id: string;
  event_name: string;
  recipient_id: string;
  channel: Channel;
  priority: NotificationPriority;
  status: NotificationStatus;
  request_id: string | null;
  data: Record<string, unknown>;
  metadata: Record<string, unknown>;
  retry_count: number;
  read_at: string | null;
  sent_at: string | null;
  rendered_subject: string | null;
  rendered_body: string | null;
  created_at: string;
  updated_at: string;
};

export type DeliveryRow = {
  id: string;
  notification_id: string;
  provider_name: string;
  delivery_status: string;
  provider_message_id: string | null;
  error: string | null;
  attempt: number;
  created_at: string;
};

export type PreferenceRow = {
  id: string;
  application_id: string;
  user_id: string;
  event_name: string;
  email_enabled: boolean;
  sms_enabled: boolean;
  push_enabled: boolean;
  inapp_enabled: boolean;
  updated_at: string;
};

/** Where to deliver a message on one channel. */
export type ResolvedRecipient = {
  subscriberId: string;
  address: string | string[];
};

export type OutgoingMessage = {
  notificationId: string;
  applicationId: string;
  event: string;
  subject?: string;
  body: string;
  /** True when body is HTML (email templates). */
  isHtml: boolean;
  data: Record<string, unknown>;
};

export type ProviderResponse = {
  success: boolean;
  messageId?: string;
  error?: string;
  /** Whether a later attempt could succeed (network errors, rate limits, 5xx). */
  retryable: boolean;
};

export interface Provider {
  name: string;
  channel: Channel;
  send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse>;
}

/** The message placed on the queue. */
export type QueueMessage = {
  notification_id: string;
  priority: NotificationPriority;
  attempt: number;
};
