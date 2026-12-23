import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type {
  Application,
  Channel,
  DeliveryRow,
  NotificationRow,
  NotificationStatus,
  PreferenceRow,
  Subscriber,
  Template
} from "../types";

/**
 * All database access goes through this module, so the rest of the code never
 * talks to Supabase directly and tests can replace it with an in-memory fake.
 */

function unwrap<T>(result: { data: T | null; error: PostgrestError | null }, context: string): T {
  if (result.error) {
    throw new Error(`${context}: ${result.error.message}`);
  }
  return result.data as T;
}

const APPLICATION_COLUMNS = "id, name, type, api_key_prefix, rate_limit, is_active, created_at, updated_at";

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------
export const applicationsRepo = {
  async findByKeyHash(hash: string): Promise<Application | null> {
    const result = await supabase
      .from("applications")
      .select(APPLICATION_COLUMNS)
      .eq("api_key_hash", hash)
      .maybeSingle();
    return unwrap(result, "Failed to look up application");
  },

  async findById(id: string): Promise<Application | null> {
    const result = await supabase.from("applications").select(APPLICATION_COLUMNS).eq("id", id).maybeSingle();
    return unwrap(result, "Failed to load application");
  },

  async list(): Promise<Application[]> {
    const result = await supabase
      .from("applications")
      .select(APPLICATION_COLUMNS)
      .order("created_at", { ascending: false });
    return unwrap(result, "Failed to list applications") ?? [];
  },

  async create(input: {
    name: string;
    type: string;
    rate_limit: number;
    api_key_hash: string;
    api_key_prefix: string;
  }): Promise<Application> {
    const result = await supabase.from("applications").insert(input).select(APPLICATION_COLUMNS).single();
    return unwrap(result, "Failed to create application");
  },

  async update(
    id: string,
    patch: Partial<{ name: string; type: string; rate_limit: number; is_active: boolean; api_key_hash: string; api_key_prefix: string }>
  ): Promise<Application | null> {
    const result = await supabase
      .from("applications")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select(APPLICATION_COLUMNS)
      .maybeSingle();
    return unwrap(result, "Failed to update application");
  },

  async remove(id: string): Promise<boolean> {
    const result = await supabase.from("applications").delete().eq("id", id).select("id");
    return (unwrap(result, "Failed to delete application") ?? []).length > 0;
  }
};

// ---------------------------------------------------------------------------
// Subscribers
// ---------------------------------------------------------------------------
export const subscribersRepo = {
  async find(applicationId: string, externalId: string): Promise<Subscriber | null> {
    const result = await supabase
      .from("subscribers")
      .select("*")
      .eq("application_id", applicationId)
      .eq("external_id", externalId)
      .maybeSingle();
    return unwrap(result, "Failed to load subscriber");
  },

  async list(applicationId: string, limit: number, offset: number): Promise<{ rows: Subscriber[]; total: number }> {
    const result = await supabase
      .from("subscribers")
      .select("*", { count: "exact" })
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    const rows = unwrap(result, "Failed to list subscribers") ?? [];
    return { rows, total: result.count ?? rows.length };
  },

  async upsert(
    applicationId: string,
    externalId: string,
    patch: Partial<Pick<Subscriber, "email" | "phone_number" | "push_tokens" | "preferred_language" | "metadata">>
  ): Promise<Subscriber> {
    const result = await supabase
      .from("subscribers")
      .upsert(
        { application_id: applicationId, external_id: externalId, ...patch, updated_at: new Date().toISOString() },
        { onConflict: "application_id,external_id" }
      )
      .select("*")
      .single();
    return unwrap(result, "Failed to save subscriber");
  },

  async remove(applicationId: string, externalId: string): Promise<boolean> {
    const result = await supabase
      .from("subscribers")
      .delete()
      .eq("application_id", applicationId)
      .eq("external_id", externalId)
      .select("id");
    return (unwrap(result, "Failed to delete subscriber") ?? []).length > 0;
  }
};

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------
export const templatesRepo = {
  async list(applicationId: string, filters: { event_name?: string; channel?: Channel } = {}): Promise<Template[]> {
    let query = supabase.from("notification_templates").select("*").eq("application_id", applicationId);
    if (filters.event_name) query = query.eq("event_name", filters.event_name);
    if (filters.channel) query = query.eq("channel", filters.channel);
    const result = await query.order("event_name").order("channel").order("version", { ascending: false });
    return unwrap(result, "Failed to list templates") ?? [];
  },

  async findById(applicationId: string, id: string): Promise<Template | null> {
    const result = await supabase
      .from("notification_templates")
      .select("*")
      .eq("application_id", applicationId)
      .eq("id", id)
      .maybeSingle();
    return unwrap(result, "Failed to load template");
  },

  /** Active templates for an event, newest version first. */
  async findActive(applicationId: string, eventName: string, channel?: Channel): Promise<Template[]> {
    let query = supabase
      .from("notification_templates")
      .select("*")
      .eq("application_id", applicationId)
      .eq("event_name", eventName)
      .eq("is_active", true);
    if (channel) query = query.eq("channel", channel);
    const result = await query.order("version", { ascending: false });
    return unwrap(result, "Failed to load templates") ?? [];
  },

  async latestVersion(applicationId: string, eventName: string, channel: Channel, language: string): Promise<number> {
    const result = await supabase
      .from("notification_templates")
      .select("version")
      .eq("application_id", applicationId)
      .eq("event_name", eventName)
      .eq("channel", channel)
      .eq("language", language)
      .order("version", { ascending: false })
      .limit(1);
    const rows = unwrap(result, "Failed to read template versions") ?? [];
    return rows[0]?.version ?? 0;
  },

  async deactivate(applicationId: string, eventName: string, channel: Channel, language: string): Promise<void> {
    const result = await supabase
      .from("notification_templates")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("application_id", applicationId)
      .eq("event_name", eventName)
      .eq("channel", channel)
      .eq("language", language)
      .eq("is_active", true);
    unwrap(result, "Failed to retire old template versions");
  },

  async insert(input: Omit<Template, "id" | "created_at" | "updated_at">): Promise<Template> {
    const result = await supabase.from("notification_templates").insert(input).select("*").single();
    return unwrap(result, "Failed to create template");
  },

  async update(applicationId: string, id: string, patch: Partial<Template>): Promise<Template | null> {
    const result = await supabase
      .from("notification_templates")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("application_id", applicationId)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    return unwrap(result, "Failed to update template");
  },

  async remove(applicationId: string, id: string): Promise<boolean> {
    const result = await supabase
      .from("notification_templates")
      .delete()
      .eq("application_id", applicationId)
      .eq("id", id)
      .select("id");
    return (unwrap(result, "Failed to delete template") ?? []).length > 0;
  }
};

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export type NotificationFilters = {
  status?: NotificationStatus;
  channel?: Channel;
  event_name?: string;
  recipient_id?: string;
  since?: string;
};

export const notificationsRepo = {
  async insert(row: Omit<NotificationRow, "created_at" | "updated_at" | "read_at" | "sent_at" | "rendered_subject" | "rendered_body">): Promise<NotificationRow> {
    const result = await supabase.from("notifications").insert(row).select("*").single();
    return unwrap(result, "Failed to save notification");
  },

  async findByRequestId(applicationId: string, requestId: string): Promise<NotificationRow[]> {
    const result = await supabase
      .from("notifications")
      .select("*")
      .eq("application_id", applicationId)
      .eq("request_id", requestId);
    return unwrap(result, "Failed to check request id") ?? [];
  },

  async findById(id: string, applicationId?: string): Promise<NotificationRow | null> {
    let query = supabase.from("notifications").select("*").eq("id", id);
    if (applicationId) query = query.eq("application_id", applicationId);
    const result = await query.maybeSingle();
    return unwrap(result, "Failed to load notification");
  },

  async list(
    applicationId: string | undefined,
    filters: NotificationFilters,
    limit: number,
    offset: number
  ): Promise<{ rows: NotificationRow[]; total: number }> {
    let query = supabase.from("notifications").select("*", { count: "exact" });
    if (applicationId) query = query.eq("application_id", applicationId);
    if (filters.status) query = query.eq("status", filters.status);
    if (filters.channel) query = query.eq("channel", filters.channel);
    if (filters.event_name) query = query.eq("event_name", filters.event_name);
    if (filters.recipient_id) query = query.eq("recipient_id", filters.recipient_id);
    if (filters.since) query = query.gte("created_at", filters.since);
    const result = await query.order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    const rows = unwrap(result, "Failed to list notifications") ?? [];
    return { rows, total: result.count ?? rows.length };
  },

  /** Lightweight rows for the stats endpoint. */
  async statsRows(applicationId: string | undefined, since: string, cap = 20000) {
    let query = supabase
      .from("notifications")
      .select("status, channel, created_at")
      .gte("created_at", since);
    if (applicationId) query = query.eq("application_id", applicationId);
    const result = await query.order("created_at", { ascending: false }).limit(cap);
    return (unwrap(result, "Failed to load stats") ?? []) as Array<Pick<NotificationRow, "status" | "channel" | "created_at">>;
  },

  async update(id: string, patch: Partial<NotificationRow>): Promise<void> {
    const result = await supabase
      .from("notifications")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id);
    unwrap(result, "Failed to update notification");
  },

  async inbox(
    applicationId: string,
    recipientId: string,
    options: { limit: number; offset: number; unreadOnly: boolean }
  ): Promise<{ rows: NotificationRow[]; total: number; unread: number }> {
    let query = supabase
      .from("notifications")
      .select("*", { count: "exact" })
      .eq("application_id", applicationId)
      .eq("recipient_id", recipientId)
      .eq("channel", "inapp")
      .in("status", ["sent", "queued", "processing", "retrying"]);
    if (options.unreadOnly) query = query.is("read_at", null);
    const result = await query
      .order("created_at", { ascending: false })
      .range(options.offset, options.offset + options.limit - 1);
    const rows = unwrap(result, "Failed to load inbox") ?? [];

    const unreadResult = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("application_id", applicationId)
      .eq("recipient_id", recipientId)
      .eq("channel", "inapp")
      .eq("status", "sent")
      .is("read_at", null);
    unwrap(unreadResult, "Failed to count unread notifications");

    return { rows, total: result.count ?? rows.length, unread: unreadResult.count ?? 0 };
  },

  async markRead(applicationId: string, recipientId: string, ids: string[] | "all"): Promise<number> {
    let query = supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("application_id", applicationId)
      .eq("recipient_id", recipientId)
      .eq("channel", "inapp")
      .is("read_at", null);
    if (ids !== "all") query = query.in("id", ids);
    const result = await query.select("id");
    return (unwrap(result, "Failed to mark notifications read") ?? []).length;
  }
};

// ---------------------------------------------------------------------------
// Deliveries (timeline)
// ---------------------------------------------------------------------------
export const deliveriesRepo = {
  async record(row: Omit<DeliveryRow, "id" | "created_at">): Promise<void> {
    const result = await supabase.from("notification_deliveries").insert(row);
    unwrap(result, "Failed to record delivery");
  },

  async forNotification(notificationId: string): Promise<DeliveryRow[]> {
    const result = await supabase
      .from("notification_deliveries")
      .select("*")
      .eq("notification_id", notificationId)
      .order("created_at", { ascending: true });
    return unwrap(result, "Failed to load delivery timeline") ?? [];
  }
};

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------
export const preferencesRepo = {
  async find(applicationId: string, userId: string, eventName: string): Promise<PreferenceRow | null> {
    const result = await supabase
      .from("user_notification_preferences")
      .select("*")
      .eq("application_id", applicationId)
      .eq("user_id", userId)
      .eq("event_name", eventName)
      .maybeSingle();
    return unwrap(result, "Failed to load preference");
  },

  async listForUser(applicationId: string, userId: string): Promise<PreferenceRow[]> {
    const result = await supabase
      .from("user_notification_preferences")
      .select("*")
      .eq("application_id", applicationId)
      .eq("user_id", userId)
      .order("event_name");
    return unwrap(result, "Failed to load preferences") ?? [];
  },

  async upsert(
    applicationId: string,
    userId: string,
    eventName: string,
    patch: Partial<Pick<PreferenceRow, "email_enabled" | "sms_enabled" | "push_enabled" | "inapp_enabled">>
  ): Promise<PreferenceRow> {
    const result = await supabase
      .from("user_notification_preferences")
      .upsert(
        { application_id: applicationId, user_id: userId, event_name: eventName, ...patch, updated_at: new Date().toISOString() },
        { onConflict: "application_id,user_id,event_name" }
      )
      .select("*")
      .single();
    return unwrap(result, "Failed to save preference");
  }
};

export const healthRepo = {
  async ping(): Promise<boolean> {
    const result = await supabase.from("applications").select("id", { count: "exact", head: true });
    return !result.error;
  }
};
