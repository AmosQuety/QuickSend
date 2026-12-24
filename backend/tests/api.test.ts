import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/db/repositories", async () => await import("./fakeDb"));

import { createApp } from "../src/app";
import { db, resetDb } from "./fakeDb";

const app = createApp();
const ADMIN = { Authorization: "Bearer test-admin-key-0123456789" };

async function createApplication(name = "Shop", rate_limit = 1000) {
  const res = await request(app).post("/api/v1/applications").set(ADMIN).send({ name, rate_limit });
  expect(res.status).toBe(201);
  return res.body as { id: string; api_key: string; api_key_prefix: string };
}

beforeEach(() => resetDb());

describe("health and docs", () => {
  it("reports service health", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.services).toEqual({ database: "ok", cache: "ok", queue: "ok" });
    expect(res.body.providers).toMatchObject({ email: "mock-email", inapp: "inapp" });
  });

  it("serves the OpenAPI document", async () => {
    const res = await request(app).get("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
  });

  it("returns JSON 404s", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Not found");
  });
});

describe("applications (admin)", () => {
  it("needs the admin key", async () => {
    expect((await request(app).get("/api/v1/applications")).status).toBe(401);
    expect((await request(app).get("/api/v1/applications").set({ Authorization: "Bearer wrong-key-123456789" })).status).toBe(401);
  });

  it("shows the key once and never lists it", async () => {
    const created = await createApplication();
    expect(created.api_key.startsWith("qs_live_")).toBe(true);
    expect(db.applications[0]).not.toHaveProperty("api_key");

    const list = await request(app).get("/api/v1/applications").set(ADMIN);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].api_key).toBeUndefined();
    expect(list.body[0].api_key_hash).toBeUndefined();
    expect(list.body[0].api_key_prefix).toBe(created.api_key_prefix);
  });

  it("rotates the key", async () => {
    const created = await createApplication();
    const rotated = await request(app).post(`/api/v1/applications/${created.id}/rotate-key`).set(ADMIN);
    expect(rotated.status).toBe(200);
    expect(rotated.body.api_key).not.toEqual(created.api_key);
  });

  it("blocks a disabled application", async () => {
    const created = await createApplication();
    await request(app).patch(`/api/v1/applications/${created.id}`).set(ADMIN).send({ is_active: false });
    // The disabled flag is read from the database once the short key cache expires; use a new key to skip the cache.
    const rotated = await request(app).post(`/api/v1/applications/${created.id}/rotate-key`).set(ADMIN);
    const res = await request(app).get("/api/v1/templates").set("x-api-key", rotated.body.api_key);
    expect(res.status).toBe(403);
  });
});

describe("triggering notifications", () => {
  it("rejects missing or unknown keys", async () => {
    const body = { event: "WELCOME", recipient_id: "u1", channel: "email" };
    expect((await request(app).post("/api/v1/notifications/trigger").send(body)).status).toBe(401);
    expect((await request(app).post("/api/v1/notifications/trigger").set("x-api-key", "qs_live_unknownkey000").send(body)).status).toBe(401);
  });

  it("validates the payload", async () => {
    const { api_key } = await createApplication();
    const res = await request(app).post("/api/v1/notifications/trigger").set("x-api-key", api_key).send({ event: "" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid request");
  });

  it("queues one notification per channel and saves inline contact details", async () => {
    const { api_key, id } = await createApplication();
    const res = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", api_key)
      .send({
        event: "ORDER_SHIPPED",
        recipient_id: "user_123",
        channels: ["email", "inapp"],
        data: { order_id: "ORD-1" },
        recipient: { email: "a@example.com" }
      });

    expect(res.status).toBe(202);
    expect(res.body.notifications).toHaveLength(2);
    expect(res.body.status).toBe("queued");
    expect(db.notifications.map((n) => n.channel).sort()).toEqual(["email", "inapp"]);
    expect(db.subscribers).toMatchObject([{ application_id: id, external_id: "user_123", email: "a@example.com" }]);
  });

  it("uses every channel that has a template when none is given", async () => {
    const { api_key } = await createApplication();
    for (const channel of ["sms", "inapp"]) {
      await request(app)
        .post("/api/v1/templates")
        .set("x-api-key", api_key)
        .send({ event_name: "OTP", channel, template_content: "Code {{ code }}" })
        .expect(201);
    }
    const res = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", api_key)
      .send({ event: "OTP", recipient_id: "u1", priority: "immediate", data: { code: "1" } });
    expect(res.status).toBe(202);
    expect(res.body.notifications.map((n: { channel: string }) => n.channel).sort()).toEqual(["inapp", "sms"]);
  });

  it("explains when there's no template and no channel", async () => {
    const { api_key } = await createApplication();
    const res = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", api_key)
      .send({ event: "NOTHING", recipient_id: "u1" });
    expect(res.status).toBe(422);
  });

  it("is idempotent on request_id, per application", async () => {
    const first = await createApplication("A");
    const second = await createApplication("B");
    const body = { event: "WELCOME", recipient_id: "u1", channel: "inapp", request_id: "req-1", data: { message: "hi" } };

    const a1 = await request(app).post("/api/v1/notifications/trigger").set("x-api-key", first.api_key).send(body);
    const a2 = await request(app).post("/api/v1/notifications/trigger").set("x-api-key", first.api_key).send(body);
    const b1 = await request(app).post("/api/v1/notifications/trigger").set("x-api-key", second.api_key).send(body);

    expect(a1.status).toBe(202);
    expect(a2.status).toBe(200);
    expect(a2.body.duplicate).toBe(true);
    expect(a2.body.notification_id).toBe(a1.body.notification_id);
    expect(b1.status).toBe(202);
    expect(db.notifications).toHaveLength(2);
  });

  it("enforces the per-application rate limit", async () => {
    const { api_key } = await createApplication("Limited", 2);
    const send = () =>
      request(app)
        .post("/api/v1/notifications/trigger")
        .set("x-api-key", api_key)
        .send({ event: "E", recipient_id: "u1", channel: "inapp", data: { message: "x" } });
    expect((await send()).status).toBe(202);
    const second = await send();
    expect(second.status).toBe(202);
    expect(second.headers["x-ratelimit-remaining"]).toBe("0");
    const third = await send();
    expect(third.status).toBe(429);
    expect(third.headers["retry-after"]).toBeDefined();
  });
});

describe("tenant isolation", () => {
  it("one application can't see another's notifications or templates", async () => {
    const a = await createApplication("A");
    const b = await createApplication("B");
    const trig = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", a.api_key)
      .send({ event: "E", recipient_id: "u1", channel: "inapp", data: { message: "x" } });
    const id = trig.body.notification_id;

    expect((await request(app).get(`/api/v1/notifications/${id}`).set("x-api-key", a.api_key)).status).toBe(200);
    expect((await request(app).get(`/api/v1/notifications/${id}`).set("x-api-key", b.api_key)).status).toBe(404);
    const listB = await request(app).get("/api/v1/notifications").set("x-api-key", b.api_key);
    expect(listB.body.data).toHaveLength(0);
  });

  it("the dashboard can act for an application with the admin key", async () => {
    const a = await createApplication("A");
    const res = await request(app).get("/api/v1/templates").set(ADMIN).set("x-application-id", a.id);
    expect(res.status).toBe(200);
    expect((await request(app).get("/api/v1/templates").set(ADMIN)).status).toBe(401);
  });
});

describe("templates", () => {
  it("versions templates and keeps one active", async () => {
    const { api_key } = await createApplication();
    const v1 = await request(app)
      .post("/api/v1/templates")
      .set("x-api-key", api_key)
      .send({ event_name: "WELCOME", channel: "email", subject: "Hi", template_content: "<p>v1</p>" });
    expect(v1.body.version).toBe(1);

    const v2 = await request(app).put(`/api/v1/templates/${v1.body.id}`).set("x-api-key", api_key).send({ template_content: "<p>v2</p>" });
    expect(v2.body.version).toBe(2);
    expect(v2.body.subject).toBe("Hi");
    expect(db.templates.filter((t) => t.is_active).map((t) => t.version)).toEqual([2]);

    await request(app).post(`/api/v1/templates/${v1.body.id}/activate`).set("x-api-key", api_key).expect(200);
    expect(db.templates.filter((t) => t.is_active).map((t) => t.version)).toEqual([1]);
  });

  it("rejects a template that doesn't parse", async () => {
    const { api_key } = await createApplication();
    const res = await request(app)
      .post("/api/v1/templates")
      .set("x-api-key", api_key)
      .send({ event_name: "WELCOME", channel: "sms", template_content: "{% if %}" });
    expect(res.status).toBe(400);
  });

  it("previews without saving", async () => {
    const { api_key } = await createApplication();
    const res = await request(app)
      .post("/api/v1/templates/preview")
      .set("x-api-key", api_key)
      .send({ channel: "sms", template_content: "Hi {{ name }}", data: { name: "Amos" } });
    expect(res.body).toEqual({ body: "Hi Amos", isHtml: false });
    expect(db.templates).toHaveLength(0);
  });
});

describe("subscribers, preferences and the inbox", () => {
  it("saves subscribers and preferences on the original /users path too", async () => {
    const { api_key } = await createApplication();
    await request(app).put("/api/v1/subscribers/u1").set("x-api-key", api_key).send({ email: "u1@example.com", phone_number: "+256700000000" }).expect(200);
    const bad = await request(app).put("/api/v1/subscribers/u1").set("x-api-key", api_key).send({ phone_number: "0700" });
    expect(bad.status).toBe(400);

    await request(app).put("/api/v1/users/u1/preferences/WELCOME").set("x-api-key", api_key).send({ sms_enabled: false }).expect(200);
    const prefs = await request(app).get("/api/v1/subscribers/u1/preferences").set("x-api-key", api_key);
    expect(prefs.body).toMatchObject([{ event_name: "WELCOME", sms_enabled: false, email_enabled: true }]);
  });

  it("lets a subscriber read only their own inbox with a token", async () => {
    const { api_key } = await createApplication();
    await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", api_key)
      .send({ event: "E", recipient_id: "u1", channel: "inapp", data: { message: "hello" } });
    db.notifications.forEach((n) => (n.status = "sent"));

    const tokenRes = await request(app).post("/api/v1/subscribers/u1/token").set("x-api-key", api_key);
    expect(tokenRes.status).toBe(201);
    const token = tokenRes.body.token;

    const inbox = await request(app).get("/api/v1/inbox/u1").set("x-subscriber-token", token);
    expect(inbox.status).toBe(200);
    expect(inbox.body.unread_count).toBe(1);
    expect(inbox.body.notifications[0]).toMatchObject({ body: "hello", read: false });

    expect((await request(app).get("/api/v1/inbox/u2").set("x-subscriber-token", token)).status).toBe(403);
    expect((await request(app).get("/api/v1/inbox/u1").set("x-subscriber-token", "bad.token")).status).toBe(401);
    expect((await request(app).get("/api/v1/inbox/u1")).status).toBe(401);

    const read = await request(app).post("/api/v1/inbox/u1/read").set("x-subscriber-token", token).send({ all: true });
    expect(read.body.updated).toBe(1);
    const after = await request(app).get("/api/v1/inbox/u1").set("x-subscriber-token", token);
    expect(after.body.unread_count).toBe(0);
  });
});

describe("admin views", () => {
  it("summarises delivery stats", async () => {
    const { api_key } = await createApplication();
    for (let i = 0; i < 3; i++) {
      await request(app)
        .post("/api/v1/notifications/trigger")
        .set("x-api-key", api_key)
        .send({ event: "E", recipient_id: `u${i}`, channel: "inapp", data: { message: "x" } });
    }
    db.notifications[0].status = "sent";
    db.notifications[1].status = "sent";
    db.notifications[2].status = "failed";

    const res = await request(app).get("/api/v1/admin/stats?days=7").set(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.delivery_rate).toBe(66.7);
    expect(res.body.daily).toHaveLength(7);
    expect(res.body.daily[6].total).toBe(3);

    expect((await request(app).get("/api/v1/admin/stats")).status).toBe(401);
  });

  it("retries a failed notification", async () => {
    const { api_key } = await createApplication();
    const trig = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", api_key)
      .send({ event: "E", recipient_id: "u1", channel: "inapp", data: { message: "x" } });
    const id = trig.body.notification_id;

    expect((await request(app).post(`/api/v1/notifications/${id}/retry`).set("x-api-key", api_key)).status).toBe(409);
    db.notifications[0].status = "failed";
    expect((await request(app).post(`/api/v1/notifications/${id}/retry`).set("x-api-key", api_key)).status).toBe(202);
    expect(db.notifications[0].status).toBe("queued");
  });
});
