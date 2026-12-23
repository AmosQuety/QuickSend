/**
 * QuickSend Node.js SDK. No dependencies: it uses the global fetch (Node 18+).
 *
 *   import { QuickSend } from "quicksend-node";
 *   const quicksend = new QuickSend({ apiKey: process.env.QUICKSEND_API_KEY!, baseUrl: "https://your-quicksend.example.com" });
 *   await quicksend.trigger({ event: "ORDER_SHIPPED", recipient_id: "user_123", data: { order_id: "ORD-1" } });
 */

export type Channel = "email" | "sms" | "push" | "inapp";
export type Priority = "immediate" | "transactional" | "batch";
export type NotificationStatus = "queued" | "processing" | "retrying" | "sent" | "skipped" | "failed";

export type TriggerInput = {
  event: string;
  recipient_id: string;
  channel?: Channel;
  channels?: Channel[];
  priority?: Priority;
  /** Idempotency key. Sending it again returns the original notifications instead of sending twice. */
  request_id?: string;
  data?: Record<string, unknown>;
  recipient?: { email?: string; phone_number?: string; push_tokens?: string[]; preferred_language?: string };
};

export type TriggerResult = {
  notification_id: string;
  status: NotificationStatus;
  duplicate: boolean;
  notifications: Array<{ id: string; channel: Channel; status: NotificationStatus }>;
};

export type Page<T> = { data: T[]; pagination: { total: number; limit: number; offset: number; has_more: boolean } };

export type Notification = {
  id: string;
  event_name: string;
  recipient_id: string;
  channel: Channel;
  priority: Priority;
  status: NotificationStatus;
  data: Record<string, unknown>;
  metadata: Record<string, unknown>;
  retry_count: number;
  rendered_subject: string | null;
  rendered_body: string | null;
  created_at: string;
  timeline?: Array<{ provider_name: string; delivery_status: string; error: string | null; attempt: number; created_at: string }>;
};

export type Subscriber = {
  external_id: string;
  email: string | null;
  phone_number: string | null;
  push_tokens: string[];
  preferred_language: string;
  metadata: Record<string, unknown>;
};

export type Preferences = Partial<Record<"email_enabled" | "sms_enabled" | "push_enabled" | "inapp_enabled", boolean>>;

export type Template = {
  id: string;
  event_name: string;
  channel: Channel;
  language: string;
  subject: string | null;
  template_content: string;
  version: number;
  is_active: boolean;
};

export class QuickSendError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "QuickSendError";
    this.status = status;
    this.details = details;
  }
}

type Options = {
  baseUrl: string;
  /** Retries for network errors, 429 and 5xx on safe requests. Default 2. */
  maxRetries?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

type CallOptions = { method?: string; body?: unknown; query?: Record<string, unknown>; retry?: boolean; headers?: Record<string, string> };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class Transport {
  private readonly baseUrl: string;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: Options, private readonly authHeaders: Record<string, string>) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.maxRetries = options.maxRetries ?? 2;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetch ?? fetch;
  }

  async call<T>(path: string, { method = "GET", body, query, retry, headers }: CallOptions = {}): Promise<T> {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
    }
    const url = `${this.baseUrl}/api/v1${path}${search.toString() ? `?${search}` : ""}`;
    const canRetry = retry ?? method === "GET";

    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          method,
          signal: controller.signal,
          headers: { ...this.authHeaders, ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
          body: body !== undefined ? JSON.stringify(body) : undefined
        });

        if (response.status === 204) return undefined as T;
        const payload = await response.json().catch(() => ({}));

        if (response.ok) return payload as T;

        const retryable = response.status === 429 || response.status >= 500;
        if (canRetry && retryable && attempt < this.maxRetries) {
          const retryAfter = Number(response.headers.get("retry-after"));
          await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** attempt);
          continue;
        }
        throw new QuickSendError(response.status, payload.error ?? `QuickSend request failed (${response.status})`, payload.details);
      } catch (error) {
        if (error instanceof QuickSendError) throw error;
        if (canRetry && attempt < this.maxRetries) {
          await sleep(250 * 2 ** attempt);
          continue;
        }
        throw new QuickSendError(0, `Could not reach QuickSend: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        clearTimeout(timer);
      }
    }
  }
}

/** Server-side client. Keep the API key on your server. */
export class QuickSend {
  private readonly http: Transport;

  constructor(options: Options & { apiKey: string }) {
    if (!options.apiKey) throw new Error("QuickSend: apiKey is required");
    this.http = new Transport(options, { "x-api-key": options.apiKey });
  }

  /** Send a notification. Retried automatically only when request_id is set, so it can never send twice. */
  trigger(input: TriggerInput): Promise<TriggerResult> {
    return this.http.call("/notifications/trigger", { method: "POST", body: input, retry: Boolean(input.request_id) });
  }

  readonly notifications = {
    get: (id: string) => this.http.call<Notification>(`/notifications/${encodeURIComponent(id)}`),
    list: (filters: { status?: NotificationStatus; channel?: Channel; event_name?: string; recipient_id?: string; limit?: number; offset?: number } = {}) =>
      this.http.call<Page<Notification>>("/notifications", { query: filters }),
    retry: (id: string) => this.http.call<{ notification_id: string; status: string }>(`/notifications/${encodeURIComponent(id)}/retry`, { method: "POST" })
  };

  readonly subscribers = {
    upsert: (id: string, details: Partial<Omit<Subscriber, "external_id">>) =>
      this.http.call<Subscriber>(`/subscribers/${encodeURIComponent(id)}`, { method: "PUT", body: details, retry: true }),
    get: (id: string) => this.http.call<Subscriber>(`/subscribers/${encodeURIComponent(id)}`),
    remove: (id: string) => this.http.call<void>(`/subscribers/${encodeURIComponent(id)}`, { method: "DELETE" }),
    /** A short-lived token for the subscriber's own browser or app: inbox and live updates. */
    createToken: (id: string, ttlSeconds?: number) =>
      this.http.call<{ token: string; expires_at: string }>(`/subscribers/${encodeURIComponent(id)}/token`, {
        method: "POST",
        body: ttlSeconds ? { ttl_seconds: ttlSeconds } : {}
      })
  };

  readonly preferences = {
    list: (subscriberId: string) =>
      this.http.call<Array<Preferences & { event_name: string }>>(`/subscribers/${encodeURIComponent(subscriberId)}/preferences`),
    /** Use "*" as the event to set the default for every event. */
    set: (subscriberId: string, event: string, preferences: Preferences) =>
      this.http.call(`/subscribers/${encodeURIComponent(subscriberId)}/preferences/${encodeURIComponent(event)}`, {
        method: "PUT",
        body: preferences,
        retry: true
      })
  };

  readonly templates = {
    list: (filters: { event_name?: string; channel?: Channel } = {}) => this.http.call<Template[]>("/templates", { query: filters }),
    create: (input: { event_name: string; channel: Channel; language?: string; subject?: string | null; template_content: string }) =>
      this.http.call<Template>("/templates", { method: "POST", body: input }),
    update: (id: string, input: { subject?: string | null; template_content?: string }) =>
      this.http.call<Template>(`/templates/${encodeURIComponent(id)}`, { method: "PUT", body: input }),
    preview: (input: { channel: Channel; subject?: string | null; template_content: string; data?: Record<string, unknown> }) =>
      this.http.call<{ subject?: string; body: string; isHtml: boolean }>("/templates/preview", { method: "POST", body: input, retry: true })
  };
}

export type InboxItem = {
  id: string;
  event: string;
  subject: string | null;
  body: string | null;
  data: Record<string, unknown>;
  read: boolean;
  read_at: string | null;
  created_at: string;
};

/**
 * Browser-safe inbox client: uses a subscriber token, never the API key.
 * For live updates, connect Socket.IO with the same token:
 *   io(baseUrl, { auth: { token } }).on("notification", (n) => ...)
 */
export class QuickSendInbox {
  private readonly http: Transport;
  private readonly path: string;

  constructor(options: Options & { subscriberId: string; token: string }) {
    this.http = new Transport(options, { "x-subscriber-token": options.token });
    this.path = `/inbox/${encodeURIComponent(options.subscriberId)}`;
  }

  list(options: { unread?: boolean; limit?: number; offset?: number } = {}) {
    return this.http.call<{ notifications: InboxItem[]; unread_count: number; pagination: Page<unknown>["pagination"] }>(this.path, {
      query: options
    });
  }

  markRead(ids: string[]) {
    return this.http.call<{ updated: number }>(`${this.path}/read`, { method: "POST", body: { ids }, retry: true });
  }

  markAllRead() {
    return this.http.call<{ updated: number }>(`${this.path}/read`, { method: "POST", body: { all: true }, retry: true });
  }
}
