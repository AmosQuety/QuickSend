/**
 * An in-memory stand-in for src/db/repositories.ts, used with vi.mock so the
 * API and worker can be tested without Supabase.
 */
import { randomUUID } from "node:crypto";
import type {
  Application,
  Channel,
  DeliveryRow,
  NotificationRow,
  PreferenceRow,
  Subscriber,
  Template
} from "../src/types";
import type { NotificationFilters } from "../src/db/repositories";

type AppRow = Application & { api_key_hash: string };

export const db = {
  applications: [] as AppRow[],
  subscribers: [] as Subscriber[],
  templates: [] as Template[],
  notifications: [] as NotificationRow[],
  deliveries: [] as DeliveryRow[],
  preferences: [] as PreferenceRow[]
};

export function resetDb() {
  for (const key of Object.keys(db) as Array<keyof typeof db>) db[key].length = 0;
}

const now = () => new Date().toISOString();
const publicApp = ({ api_key_hash: _hash, ...app }: AppRow): Application => ({ ...app });

export const applicationsRepo = {
  async findByKeyHash(hash: string) {
    const app = db.applications.find((a) => a.api_key_hash === hash);
    return app ? publicApp(app) : null;
  },
  async findById(id: string) {
    const app = db.applications.find((a) => a.id === id);
    return app ? publicApp(app) : null;
  },
  async list() {
    return db.applications.map(publicApp);
  },
  async create(input: { name: string; type: string; rate_limit: number; api_key_hash: string; api_key_prefix: string }) {
    const row: AppRow = { id: randomUUID(), is_active: true, created_at: now(), updated_at: now(), ...input };
    db.applications.push(row);
    return publicApp(row);
  },
  async update(id: string, patch: Partial<AppRow>) {
    const row = db.applications.find((a) => a.id === id);
    if (!row) return null;
    Object.assign(row, patch, { updated_at: now() });
    return publicApp(row);
  },
  async remove(id: string) {
    const index = db.applications.findIndex((a) => a.id === id);
    if (index === -1) return false;
    db.applications.splice(index, 1);
    return true;
  }
};

export const subscribersRepo = {
  async find(applicationId: string, externalId: string) {
    return db.subscribers.find((s) => s.application_id === applicationId && s.external_id === externalId) ?? null;
  },
  async list(applicationId: string, limit: number, offset: number) {
    const rows = db.subscribers.filter((s) => s.application_id === applicationId);
    return { rows: rows.slice(offset, offset + limit), total: rows.length };
  },
  async upsert(applicationId: string, externalId: string, patch: Partial<Subscriber>) {
    let row = await subscribersRepo.find(applicationId, externalId);
    if (!row) {
      row = {
        id: randomUUID(),
        application_id: applicationId,
        external_id: externalId,
        email: null,
        phone_number: null,
        push_tokens: [],
        preferred_language: "en",
        metadata: {},
        created_at: now(),
        updated_at: now()
      };
      db.subscribers.push(row);
    }
    Object.assign(row, patch, { updated_at: now() });
    return row;
  },
  async remove(applicationId: string, externalId: string) {
    const index = db.subscribers.findIndex((s) => s.application_id === applicationId && s.external_id === externalId);
    if (index === -1) return false;
    db.subscribers.splice(index, 1);
    return true;
  }
};

export const templatesRepo = {
  async list(applicationId: string, filters: { event_name?: string; channel?: Channel } = {}) {
    return db.templates.filter(
      (t) =>
        t.application_id === applicationId &&
        (!filters.event_name || t.event_name === filters.event_name) &&
        (!filters.channel || t.channel === filters.channel)
    );
  },
  async findById(applicationId: string, id: string) {
    return db.templates.find((t) => t.application_id === applicationId && t.id === id) ?? null;
  },
  async findActive(applicationId: string, eventName: string, channel?: Channel) {
    return db.templates
      .filter((t) => t.application_id === applicationId && t.event_name === eventName && t.is_active && (!channel || t.channel === channel))
      .sort((a, b) => b.version - a.version);
  },
  async latestVersion(applicationId: string, eventName: string, channel: Channel, language: string) {
    return db.templates
      .filter((t) => t.application_id === applicationId && t.event_name === eventName && t.channel === channel && t.language === language)
      .reduce((max, t) => Math.max(max, t.version), 0);
  },
  async deactivate(applicationId: string, eventName: string, channel: Channel, language: string) {
    db.templates
      .filter((t) => t.application_id === applicationId && t.event_name === eventName && t.channel === channel && t.language === language)
      .forEach((t) => (t.is_active = false));
  },
  async insert(input: Omit<Template, "id" | "created_at" | "updated_at">) {
    const row: Template = { id: randomUUID(), created_at: now(), updated_at: now(), ...input };
    db.templates.push(row);
    return row;
  },
  async update(applicationId: string, id: string, patch: Partial<Template>) {
    const row = await templatesRepo.findById(applicationId, id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  },
  async remove(applicationId: string, id: string) {
    const index = db.templates.findIndex((t) => t.application_id === applicationId && t.id === id);
    if (index === -1) return false;
    db.templates.splice(index, 1);
    return true;
  }
};

export const notificationsRepo = {
  async insert(row: Omit<NotificationRow, "created_at" | "updated_at" | "read_at" | "sent_at" | "rendered_subject" | "rendered_body">) {
    if (
      row.request_id &&
      db.notifications.some((n) => n.application_id === row.application_id && n.request_id === row.request_id && n.channel === row.channel)
    ) {
      throw new Error("duplicate key value violates unique constraint");
    }
    const full: NotificationRow = {
      ...row,
      read_at: null,
      sent_at: null,
      rendered_subject: null,
      rendered_body: null,
      created_at: now(),
      updated_at: now()
    };
    db.notifications.push(full);
    return { ...full };
  },
  async findByRequestId(applicationId: string, requestId: string) {
    return db.notifications.filter((n) => n.application_id === applicationId && n.request_id === requestId);
  },
  async findById(id: string, applicationId?: string) {
    const row = db.notifications.find((n) => n.id === id && (!applicationId || n.application_id === applicationId));
    return row ? { ...row } : null;
  },
  async list(applicationId: string | undefined, filters: NotificationFilters, limit: number, offset: number) {
    const rows = db.notifications.filter(
      (n) =>
        (!applicationId || n.application_id === applicationId) &&
        (!filters.status || n.status === filters.status) &&
        (!filters.channel || n.channel === filters.channel) &&
        (!filters.event_name || n.event_name === filters.event_name) &&
        (!filters.recipient_id || n.recipient_id === filters.recipient_id)
    );
    return { rows: rows.slice(offset, offset + limit), total: rows.length };
  },
  async statsRows(applicationId: string | undefined) {
    return db.notifications.filter((n) => !applicationId || n.application_id === applicationId);
  },
  async update(id: string, patch: Partial<NotificationRow>) {
    const row = db.notifications.find((n) => n.id === id);
    if (row) Object.assign(row, patch, { updated_at: now() });
  },
  async inbox(applicationId: string, recipientId: string, options: { limit: number; offset: number; unreadOnly: boolean }) {
    const all = db.notifications.filter(
      (n) => n.application_id === applicationId && n.recipient_id === recipientId && n.channel === "inapp" && n.status !== "failed" && n.status !== "skipped"
    );
    const rows = options.unreadOnly ? all.filter((n) => !n.read_at) : all;
    return {
      rows: rows.slice(options.offset, options.offset + options.limit),
      total: rows.length,
      unread: all.filter((n) => n.status === "sent" && !n.read_at).length
    };
  },
  async markRead(applicationId: string, recipientId: string, ids: string[] | "all") {
    const rows = db.notifications.filter(
      (n) =>
        n.application_id === applicationId &&
        n.recipient_id === recipientId &&
        n.channel === "inapp" &&
        !n.read_at &&
        (ids === "all" || ids.includes(n.id))
    );
    rows.forEach((n) => (n.read_at = now()));
    return rows.length;
  }
};

export const deliveriesRepo = {
  async record(row: Omit<DeliveryRow, "id" | "created_at">) {
    db.deliveries.push({ id: randomUUID(), created_at: now(), ...row });
  },
  async forNotification(notificationId: string) {
    return db.deliveries.filter((d) => d.notification_id === notificationId);
  }
};

export const preferencesRepo = {
  async find(applicationId: string, userId: string, eventName: string) {
    return db.preferences.find((p) => p.application_id === applicationId && p.user_id === userId && p.event_name === eventName) ?? null;
  },
  async listForUser(applicationId: string, userId: string) {
    return db.preferences.filter((p) => p.application_id === applicationId && p.user_id === userId);
  },
  async upsert(applicationId: string, userId: string, eventName: string, patch: Partial<PreferenceRow>) {
    let row = await preferencesRepo.find(applicationId, userId, eventName);
    if (!row) {
      row = {
        id: randomUUID(),
        application_id: applicationId,
        user_id: userId,
        event_name: eventName,
        email_enabled: true,
        sms_enabled: true,
        push_enabled: true,
        inapp_enabled: true,
        updated_at: now()
      };
      db.preferences.push(row);
    }
    Object.assign(row, patch, { updated_at: now() });
    return row;
  }
};

export const healthRepo = {
  async ping() {
    return true;
  }
};
