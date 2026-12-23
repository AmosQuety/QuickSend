import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/db/repositories", async () => await import("./fakeDb"));

import { createApp } from "../src/app";
import { db } from "./fakeDb";
import { QuickSend, QuickSendError, QuickSendInbox } from "../../sdk/node/src";

describe("Node SDK against the API", () => {
  const server = http.createServer(createApp());
  let baseUrl = "";
  let quicksend: QuickSend;

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await fetch(`${baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: "Bearer test-admin-key-0123456789", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "SDK" })
    });
    const { api_key } = (await res.json()) as { api_key: string };
    quicksend = new QuickSend({ apiKey: api_key, baseUrl, maxRetries: 0 });
  });

  afterAll(() => server.close());

  it("covers subscribers, templates, triggers, preferences and the inbox", async () => {
    await quicksend.subscribers.upsert("u1", { email: "u1@example.com" });
    expect((await quicksend.subscribers.get("u1")).email).toBe("u1@example.com");

    await quicksend.templates.create({ event_name: "HELLO", channel: "inapp", template_content: "Hi {{ name }}" });
    expect(await quicksend.templates.list()).toHaveLength(1);

    const sent = await quicksend.trigger({ event: "HELLO", recipient_id: "u1", request_id: "r1", data: { name: "Amos" } });
    expect(sent.notifications[0].channel).toBe("inapp");
    const again = await quicksend.trigger({ event: "HELLO", recipient_id: "u1", request_id: "r1", data: { name: "Amos" } });
    expect(again.duplicate).toBe(true);

    await quicksend.preferences.set("u1", "*", { sms_enabled: false });
    expect(await quicksend.preferences.list("u1")).toMatchObject([{ event_name: "*", sms_enabled: false }]);

    db.notifications.forEach((n) => (n.status = "sent"));
    const { token } = await quicksend.subscribers.createToken("u1");
    const inbox = new QuickSendInbox({ baseUrl, subscriberId: "u1", token });
    expect((await inbox.list()).unread_count).toBe(1);
    expect((await inbox.markAllRead()).updated).toBe(1);
  });

  it("raises QuickSendError with the API's message", async () => {
    await expect(quicksend.notifications.get("missing")).rejects.toMatchObject({ status: 404, message: "Notification not found" });
    await expect(quicksend.notifications.get("missing")).rejects.toBeInstanceOf(QuickSendError);
    await expect(new QuickSend({ apiKey: "qs_live_wrongwrongwrong", baseUrl, maxRetries: 0 }).templates.list()).rejects.toMatchObject({ status: 401 });
  });
});
