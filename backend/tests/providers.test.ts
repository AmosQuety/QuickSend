import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FcmProvider, parseServiceAccount, toStringMap } from "../src/services/providers/fcmProvider";
import { isRetryableResendError } from "../src/services/providers/resendProvider";
import { isRetryableTwilioError } from "../src/services/providers/twilioProvider";
import type { OutgoingMessage } from "../src/types";

const message: OutgoingMessage = {
  notificationId: "notif_1",
  applicationId: "app",
  event: "ORDER_SHIPPED",
  subject: "Shipped",
  body: "Your order is on its way",
  isHtml: false,
  data: { order_id: "ORD-1", count: 2 }
};

describe("error classification", () => {
  it("retries only what can succeed later", () => {
    expect(isRetryableResendError({ message: "x", name: "validation_error", statusCode: 422 })).toBe(false);
    expect(isRetryableResendError({ message: "x", name: "rate_limit_exceeded", statusCode: 429 })).toBe(true);
    expect(isRetryableResendError({ message: "x", statusCode: 500 })).toBe(true);
    expect(isRetryableResendError({ message: "x", statusCode: 400 })).toBe(false);
    expect(isRetryableTwilioError({ status: 400 })).toBe(false);
    expect(isRetryableTwilioError({ status: 503 })).toBe(true);
    expect(isRetryableTwilioError({})).toBe(true);
  });
});

describe("FCM provider", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = {
    project_id: "demo-project",
    client_email: "push@demo-project.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  };

  it("parses raw and base64 service accounts", () => {
    expect(parseServiceAccount(JSON.stringify(account)).project_id).toBe("demo-project");
    expect(parseServiceAccount(Buffer.from(JSON.stringify(account)).toString("base64")).client_email).toBe(account.client_email);
    expect(() => parseServiceAccount("{}")).toThrow();
  });

  it("stringifies data values", () => {
    expect(toStringMap({ a: "x", b: 2, c: { d: 1 }, e: null })).toEqual({ a: "x", b: "2", c: '{"d":1}' });
  });

  it("gets a token once and sends to every device", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      if (String(init.body).includes("dead-token")) return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ name: "projects/demo/messages/1" }), { status: 200 });
    }) as unknown as typeof fetch;

    const provider = new FcmProvider(account, fakeFetch);
    const result = await provider.send({ subscriberId: "u1", address: ["good-token", "dead-token"] }, message);
    expect(result.success).toBe(true);

    await provider.send({ subscriberId: "u1", address: ["good-token"] }, message);
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);

    const sent = JSON.parse(calls[1].body);
    expect(sent.message.notification).toEqual({ title: "Shipped", body: "Your order is on its way" });
    expect(sent.message.data).toMatchObject({ order_id: "ORD-1", count: "2", notification_id: "notif_1" });
  });

  it("reports a permanent failure when every token is rejected", async () => {
    const fakeFetch = (async (url: string) =>
      url.includes("oauth2")
        ? new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 })
        : new Response("{}", { status: 404 })) as unknown as typeof fetch;
    const result = await new FcmProvider(account, fakeFetch).send({ subscriberId: "u1", address: "dead" }, message);
    expect(result).toMatchObject({ success: false, retryable: false });
  });
});
