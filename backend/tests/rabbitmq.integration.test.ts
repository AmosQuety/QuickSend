import { afterAll, describe, expect, it } from "vitest";
import { RabbitQueue } from "../src/services/queue";
import type { QueueMessage } from "../src/types";

// Runs only against a real broker: RABBITMQ_TEST_URL=amqp://localhost:5672 npm test
const url = process.env.RABBITMQ_TEST_URL;

const waitFor = async (check: () => boolean, ms = 5000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe.skipIf(!url)("RabbitQueue against a real broker", () => {
  // A short retry delay so the test doesn't wait 30 seconds.
  const queue = new RabbitQueue(url ?? "", 5, [300]);
  const received: Array<{ message: QueueMessage; at: number }> = [];
  let failNext = false;

  afterAll(async () => {
    await queue.close();
  });

  it("delivers to the lane, delays retries through the TTL queue, and parks dead letters", async () => {
    await queue.consume(async (message) => {
      if (failNext) {
        failNext = false;
        throw new Error("boom");
      }
      received.push({ message, at: Date.now() });
    });

    const id = `notif_it_${Date.now()}`;
    await queue.publish({ notification_id: id, priority: "immediate", attempt: 0 });
    await waitFor(() => received.some((r) => r.message.notification_id === id));

    const sentAt = Date.now();
    await queue.publish({ notification_id: `${id}_retry`, priority: "batch", attempt: 1 }, 300);
    await waitFor(() => received.some((r) => r.message.notification_id === `${id}_retry`));
    const retry = received.find((r) => r.message.notification_id === `${id}_retry`)!;
    expect(retry.at - sentAt).toBeGreaterThanOrEqual(250);
    expect(retry.message).toEqual({ notification_id: `${id}_retry`, priority: "batch", attempt: 1 });

    // A handler crash moves the message to the dead letter queue instead of losing it.
    failNext = true;
    await queue.publish({ notification_id: `${id}_crash`, priority: "transactional", attempt: 0 });
    let dead: Record<string, unknown> | null = null;
    for (let i = 0; i < 20 && !dead; i++) {
      dead = await queue.takeDeadLetter();
      if (!dead) await new Promise((r) => setTimeout(r, 100));
    }
    expect(dead).toMatchObject({ notification_id: `${id}_crash` });
    expect(String(dead!.reason)).toContain("boom");
  }, 20_000);
});

describe.skipIf(!url)("RabbitQueue shutdown", () => {
  it("waits for a message being handled before closing, without crashing", async () => {
    const queue = new RabbitQueue(url ?? "", 5, [300]);
    let started = false;
    let finished = false;
    await queue.consume(async () => {
      started = true;
      await new Promise((r) => setTimeout(r, 300));
      finished = true;
    });

    await queue.publish({ notification_id: `notif_close_${Date.now()}`, priority: "batch", attempt: 0 });
    await waitFor(() => started);
    await queue.close();
    expect(finished).toBe(true);
  }, 10_000);
});
