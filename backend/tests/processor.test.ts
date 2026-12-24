import { beforeEach, describe, expect, it } from "vitest";
import { db, deliveriesRepo, notificationsRepo, preferencesRepo, resetDb, subscribersRepo, templatesRepo } from "./fakeDb";
import { ProviderRegistry } from "../src/services/dispatcher";
import { processNotification, resolveRecipient, type ProcessorDeps } from "../src/services/processor";
import { MemoryQueue } from "../src/services/queue";
import { channelAllowed } from "../src/services/preferenceService";
import type { Channel, NotificationRow, Provider, ProviderResponse } from "../src/types";

class StubProvider implements Provider {
  name: string;
  calls: Array<Parameters<Provider["send"]>> = [];
  constructor(readonly channel: Channel, private responses: ProviderResponse[] = [{ success: true, messageId: "m1", retryable: false }]) {
    this.name = `stub-${channel}`;
  }
  async send(...args: Parameters<Provider["send"]>) {
    this.calls.push(args);
    return this.responses.length > 1 ? this.responses.shift()! : this.responses[0];
  }
}

const APP = "11111111-1111-1111-1111-111111111111";

async function addNotification(overrides: Partial<NotificationRow> = {}) {
  return notificationsRepo.insert({
    id: `notif_${Math.random().toString(36).slice(2)}`,
    application_id: APP,
    event_name: "WELCOME",
    recipient_id: "user_1",
    channel: "email",
    priority: "transactional",
    status: "queued",
    request_id: null,
    data: { name: "Amos" },
    metadata: {},
    retry_count: 0,
    ...overrides
  });
}

function makeDeps(provider: StubProvider, maxRetries = 3) {
  const queue = new MemoryQueue();
  const deps: ProcessorDeps = {
    notifications: notificationsRepo as unknown as ProcessorDeps["notifications"],
    deliveries: deliveriesRepo,
    subscribers: subscribersRepo as unknown as ProcessorDeps["subscribers"],
    templates: templatesRepo as unknown as ProcessorDeps["templates"],
    isChannelEnabled: async (appId, userId, event, channel) =>
      channelAllowed((await preferencesRepo.find(appId, userId, event)) ?? (await preferencesRepo.find(appId, userId, "*")), channel),
    providers: new ProviderRegistry().register(provider),
    queue,
    maxRetries
  };
  return { deps, queue };
}

const status = (id: string) => db.notifications.find((n) => n.id === id)!;

beforeEach(async () => {
  resetDb();
  await subscribersRepo.upsert(APP, "user_1", { email: "amos@example.com", phone_number: "+256700000001", preferred_language: "fr" });
  await templatesRepo.insert({
    application_id: APP,
    event_name: "WELCOME",
    channel: "email",
    language: "en",
    subject: "Welcome {{ name }}",
    template_content: "<p>Hello {{ name }}</p>",
    version: 1,
    is_active: true
  });
  await templatesRepo.insert({
    application_id: APP,
    event_name: "WELCOME",
    channel: "email",
    language: "fr",
    subject: "Bienvenue {{ name }}",
    template_content: "<p>Bonjour {{ name }}</p>",
    version: 1,
    is_active: true
  });
});

describe("processNotification", () => {
  it("renders the subscriber's language template and sends it", async () => {
    const provider = new StubProvider("email");
    const { deps } = makeDeps(provider);
    const n = await addNotification();

    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);

    expect(provider.calls).toHaveLength(1);
    const [recipient, message] = provider.calls[0];
    expect(recipient.address).toBe("amos@example.com");
    expect(message.subject).toBe("Bienvenue Amos");
    expect(message.body).toBe("<p>Bonjour Amos</p>");
    expect(message.isHtml).toBe(true);

    const row = status(n.id);
    expect(row.status).toBe("sent");
    expect(row.sent_at).not.toBeNull();
    expect(row.rendered_body).toBe("<p>Bonjour Amos</p>");
    expect(db.deliveries).toMatchObject([{ notification_id: n.id, delivery_status: "sent", provider_message_id: "m1", attempt: 1 }]);
  });

  it("skips a channel the subscriber turned off", async () => {
    await preferencesRepo.upsert(APP, "user_1", "*", { email_enabled: false });
    const provider = new StubProvider("email");
    const { deps } = makeDeps(provider);
    const n = await addNotification();

    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);

    expect(provider.calls).toHaveLength(0);
    expect(status(n.id).status).toBe("skipped");
    expect(db.deliveries[0].delivery_status).toBe("skipped");
  });

  it("an event-specific preference wins over the default", async () => {
    await preferencesRepo.upsert(APP, "user_1", "*", { email_enabled: false });
    await preferencesRepo.upsert(APP, "user_1", "WELCOME", { email_enabled: true });
    const provider = new StubProvider("email");
    const { deps } = makeDeps(provider);
    const n = await addNotification();
    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);
    expect(status(n.id).status).toBe("sent");
  });

  it("fails for good, without retrying, when the subscriber has no address", async () => {
    const provider = new StubProvider("push");
    const { deps, queue } = makeDeps(provider);
    const n = await addNotification({ channel: "push" });

    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);

    expect(provider.calls).toHaveLength(0);
    expect(status(n.id).status).toBe("failed");
    expect(status(n.id).metadata).toMatchObject({ permanent: true });
    expect(queue.published).toHaveLength(0);
    expect(queue.deadLetters).toHaveLength(1);
    expect(db.deliveries[0]).toMatchObject({ delivery_status: "failed" });
  });

  it("schedules a delayed retry for a retryable provider error", async () => {
    const provider = new StubProvider("email", [{ success: false, error: "timeout", retryable: true }]);
    const { deps, queue } = makeDeps(provider);
    const n = await addNotification();

    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);

    expect(status(n.id).status).toBe("retrying");
    expect(status(n.id).retry_count).toBe(1);
    expect(queue.published).toEqual([{ message: { notification_id: n.id, priority: "transactional", attempt: 1 }, delayMs: 30_000 }]);
    await queue.close();
  });

  it("does not retry an error the provider calls permanent", async () => {
    const provider = new StubProvider("email", [{ success: false, error: "invalid address", retryable: false }]);
    const { deps, queue } = makeDeps(provider);
    const n = await addNotification();
    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);
    expect(status(n.id).status).toBe("failed");
    expect(queue.published).toHaveLength(0);
    expect(queue.deadLetters).toHaveLength(1);
  });

  it("moves to the dead letter queue once retries run out", async () => {
    const provider = new StubProvider("email", [{ success: false, error: "503", retryable: true }]);
    const { deps, queue } = makeDeps(provider, 2);
    const n = await addNotification({ status: "retrying", retry_count: 2 });

    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 2 }, deps);

    expect(status(n.id).status).toBe("failed");
    expect(queue.deadLetters).toHaveLength(1);
    expect(queue.published).toHaveLength(0);
  });

  it("ignores a redelivered message for a notification that was already sent", async () => {
    const provider = new StubProvider("email");
    const { deps } = makeDeps(provider);
    const n = await addNotification({ status: "sent" });
    await processNotification({ notification_id: n.id, priority: "transactional", attempt: 0 }, deps);
    expect(provider.calls).toHaveLength(0);
  });

  it("falls back to data.message when there is no template", async () => {
    const provider = new StubProvider("sms");
    const { deps } = makeDeps(provider);
    const n = await addNotification({ channel: "sms", event_name: "OTP", data: { message: "Your code is 1234" } });
    await processNotification({ notification_id: n.id, priority: "immediate", attempt: 0 }, deps);
    expect(provider.calls[0][0].address).toBe("+256700000001");
    expect(provider.calls[0][1].body).toBe("Your code is 1234");
    expect(status(n.id).status).toBe("sent");
  });

  it("fails without a template or message", async () => {
    const provider = new StubProvider("sms");
    const { deps } = makeDeps(provider);
    const n = await addNotification({ channel: "sms", event_name: "UNKNOWN", data: {} });
    await processNotification({ notification_id: n.id, priority: "batch", attempt: 0 }, deps);
    expect(status(n.id).status).toBe("failed");
    expect(String(status(n.id).metadata.error)).toMatch(/No active sms template/);
  });
});

describe("resolveRecipient", () => {
  it("uses the subscriber id for in-app, whatever is on file", () => {
    expect(resolveRecipient("inapp", { recipient_id: "u9" }, null)).toEqual({ subscriberId: "u9", address: "u9" });
  });
});
