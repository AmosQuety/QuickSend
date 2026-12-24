import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/db/repositories", async () => await import("./fakeDb"));

import { createApp } from "../src/app";
import { attachRealtime, closeRealtime } from "../src/services/realtime";
import { RabbitQueue, setQueue } from "../src/services/queue";
import { startWorker } from "../src/services/worker";
import { db } from "./fakeDb";

/**
 * The whole pipeline with a real RabbitMQ: trigger over HTTP, the worker
 * picks it up, renders the template, "sends" through the logging provider,
 * and an in-app message reaches a browser over Socket.IO.
 * Runs only with RABBITMQ_TEST_URL set.
 */
const url = process.env.RABBITMQ_TEST_URL;
const ADMIN = { Authorization: "Bearer test-admin-key-0123456789" };

const waitFor = async (check: () => boolean, ms = 8000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe.skipIf(!url)("end to end with RabbitMQ", () => {
  const app = createApp();
  const server = http.createServer(app);
  const queue = new RabbitQueue(url ?? "", 10, [300]);
  let baseUrl = "";
  let socket: Socket | null = null;

  beforeAll(async () => {
    setQueue(queue);
    attachRealtime(server, "*");
    await new Promise<void>((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await startWorker();
  });

  afterAll(async () => {
    socket?.disconnect();
    await closeRealtime();
    await queue.close();
    server.close();
  });

  it("delivers email and in-app notifications", async () => {
    const created = await request(app).post("/api/v1/applications").set(ADMIN).send({ name: "E2E" });
    const key = created.body.api_key as string;

    await request(app)
      .post("/api/v1/templates")
      .set("x-api-key", key)
      .send({ event_name: "ORDER_SHIPPED", channel: "email", subject: "Order {{ order_id }} shipped", template_content: "<p>Hi {{ name }}, order {{ order_id }} is on its way.</p>" })
      .expect(201);
    await request(app)
      .post("/api/v1/templates")
      .set("x-api-key", key)
      .send({ event_name: "ORDER_SHIPPED", channel: "inapp", subject: "Shipped", template_content: "Order {{ order_id }} is on its way" })
      .expect(201);

    const { body: tokenBody } = await request(app).post("/api/v1/subscribers/user_42/token").set("x-api-key", key).expect(201);
    const live: Array<{ body: string; id: string }> = [];
    socket = connect(baseUrl, { auth: { token: tokenBody.token }, transports: ["websocket"] });
    socket.on("notification", (payload) => live.push(payload));
    await waitFor(() => Boolean(socket?.connected));

    const trigger = await request(app)
      .post("/api/v1/notifications/trigger")
      .set("x-api-key", key)
      .send({ event: "ORDER_SHIPPED", recipient_id: "user_42", data: { name: "Amos", order_id: "ORD-9" }, recipient: { email: "amos@example.com" } });
    expect(trigger.status).toBe(202);
    expect(trigger.body.notifications).toHaveLength(2);

    await waitFor(() => db.notifications.every((n) => n.status === "sent"));

    const email = db.notifications.find((n) => n.channel === "email")!;
    expect(email.rendered_subject).toBe("Order ORD-9 shipped");
    expect(email.rendered_body).toBe("<p>Hi Amos, order ORD-9 is on its way.</p>");

    await waitFor(() => live.length === 1);
    expect(live[0].body).toBe("Order ORD-9 is on its way");

    const inbox = await request(app).get("/api/v1/inbox/user_42").set("x-subscriber-token", tokenBody.token);
    expect(inbox.body.unread_count).toBe(1);

    const detail = await request(app).get(`/api/v1/notifications/${email.id}`).set("x-api-key", key);
    expect(detail.body.timeline).toMatchObject([{ provider_name: "mock-email", delivery_status: "sent", attempt: 1 }]);
  }, 30_000);

  it("refuses a socket without a valid token", async () => {
    const bad = connect(baseUrl, { auth: { token: "nope" }, transports: ["websocket"], reconnection: false });
    const error = await new Promise<Error>((resolve) => bad.on("connect_error", resolve));
    expect(error.message).toBe("unauthorized");
    bad.disconnect();
  });
});
