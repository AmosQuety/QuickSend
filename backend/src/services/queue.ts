import { connect, type ChannelModel, type ConfirmChannel, type ConsumeMessage } from "amqplib";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import { RETRY_DELAYS_MS } from "../lib/backoff";
import { PRIORITIES, type NotificationPriority, type QueueMessage } from "../types";

export type QueueHandler = (message: QueueMessage) => Promise<void>;

export interface QueueDriver {
  readonly kind: "rabbitmq" | "memory";
  /** Publish a message, optionally delayed (used for retries). */
  publish(message: QueueMessage, delayMs?: number): Promise<void>;
  /** Park a message that can't be delivered, for inspection. */
  publishDeadLetter(message: QueueMessage, reason: string): Promise<void>;
  consume(handler: QueueHandler): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export const laneQueue = (priority: NotificationPriority) => `notifications.${priority}`;
export const DEAD_LETTER_QUEUE = "notifications.dead_letter";
const retryQueue = (priority: NotificationPriority, delayMs: number) => `notifications.${priority}.retry.${delayMs}`;

/** Round a requested delay up to one of the fixed retry queues. */
export function pickRetryDelay(delayMs: number, delays: number[] = RETRY_DELAYS_MS): number {
  return delays.find((d) => d >= delayMs) ?? delays[delays.length - 1];
}

// ---------------------------------------------------------------------------
// RabbitMQ
// ---------------------------------------------------------------------------
/**
 * Topology:
 *  - one durable queue per priority lane (immediate, transactional, batch)
 *  - delayed retries use TTL queues that dead-letter back into their lane,
 *    so a pending retry survives a restart (unlike an in-process timer)
 *  - a dead letter queue for messages that ran out of retries
 */
export class RabbitQueue implements QueueDriver {
  readonly kind = "rabbitmq" as const;
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private connecting: Promise<ConfirmChannel> | null = null;
  private handler: QueueHandler | null = null;
  private closing = false;
  private inFlight = 0;

  constructor(
    private readonly url: string,
    private readonly prefetch: number,
    private readonly retryDelays: number[] = RETRY_DELAYS_MS
  ) {}

  private async setup(): Promise<ConfirmChannel> {
    const connection = await connect(this.url);
    connection.on("error", (err) => logger.error({ err }, "RabbitMQ connection error"));
    connection.on("close", () => {
      this.connection = null;
      this.channel = null;
      if (!this.closing) {
        logger.warn("RabbitMQ connection closed, reconnecting in 5 seconds");
        setTimeout(() => void this.reconnect(), 5000).unref();
      }
    });

    const channel = await connection.createConfirmChannel();
    await channel.prefetch(this.prefetch);
    await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });

    for (const priority of PRIORITIES) {
      await channel.assertQueue(laneQueue(priority), { durable: true });
      for (const delay of this.retryDelays) {
        await channel.assertQueue(retryQueue(priority, delay), {
          durable: true,
          arguments: {
            "x-message-ttl": delay,
            "x-dead-letter-exchange": "",
            "x-dead-letter-routing-key": laneQueue(priority)
          }
        });
      }
    }

    this.connection = connection;
    this.channel = channel;
    return channel;
  }

  private async getChannel(): Promise<ConfirmChannel> {
    if (this.channel) return this.channel;
    if (!this.connecting) {
      this.connecting = this.setup().finally(() => {
        this.connecting = null;
      });
    }
    return this.connecting;
  }

  private async reconnect() {
    try {
      await this.getChannel();
      if (this.handler) await this.startConsumers(this.handler);
      logger.info("RabbitMQ reconnected");
    } catch (err) {
      logger.error({ err }, "RabbitMQ reconnect failed, retrying in 10 seconds");
      setTimeout(() => void this.reconnect(), 10000).unref();
    }
  }

  private async send(queue: string, message: QueueMessage | Record<string, unknown>): Promise<void> {
    const channel = await this.getChannel();
    await new Promise<void>((resolve, reject) => {
      channel.sendToQueue(
        queue,
        Buffer.from(JSON.stringify(message)),
        { persistent: true, contentType: "application/json" },
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  async publish(message: QueueMessage, delayMs = 0): Promise<void> {
    const queue = delayMs > 0 ? retryQueue(message.priority, pickRetryDelay(delayMs, this.retryDelays)) : laneQueue(message.priority);
    await this.send(queue, message);
  }

  async publishDeadLetter(message: QueueMessage, reason: string): Promise<void> {
    await this.send(DEAD_LETTER_QUEUE, { ...message, reason, dead_lettered_at: new Date().toISOString() });
  }

  private async startConsumers(handler: QueueHandler) {
    const channel = await this.getChannel();
    for (const priority of PRIORITIES) {
      await channel.consume(laneQueue(priority), (raw: ConsumeMessage | null) => {
        if (!raw) return;
        let message: QueueMessage;
        try {
          const parsed = JSON.parse(raw.content.toString());
          message = { notification_id: parsed.notification_id, priority: parsed.priority ?? priority, attempt: parsed.attempt ?? 0 };
          if (!message.notification_id) throw new Error("missing notification_id");
        } catch (err) {
          logger.error({ err }, "Dropping malformed queue message");
          channel.nack(raw, false, false);
          return;
        }

        // Ack or nack can throw if the channel closed while the message was
        // being handled. RabbitMQ then redelivers it, and the worker skips
        // notifications that already finished, so it's safe to log and move on.
        const settle = (action: () => void) => {
          try {
            action();
          } catch (err) {
            logger.warn({ err, notificationId: message.notification_id }, "Channel closed before the message was acknowledged; it will be redelivered");
          }
        };

        this.inFlight += 1;
        handler(message)
          .then(
            () => settle(() => channel.ack(raw)),
            async (err) => {
              // The handler deals with provider errors itself; anything that
              // reaches here is unexpected, so park the message rather than lose it.
              logger.error({ err, notificationId: message.notification_id }, "Worker crashed on message");
              try {
                await this.publishDeadLetter(message, `worker_error: ${err instanceof Error ? err.message : String(err)}`);
                settle(() => channel.ack(raw));
              } catch {
                settle(() => channel.nack(raw, false, true));
              }
            }
          )
          .finally(() => {
            this.inFlight -= 1;
          });
      });
    }
  }

  async consume(handler: QueueHandler): Promise<void> {
    this.handler = handler;
    await this.startConsumers(handler);
  }

  async ping(): Promise<boolean> {
    try {
      await this.getChannel();
      return true;
    } catch {
      return false;
    }
  }

  /** For tests and tooling: read one message from the dead letter queue. */
  async takeDeadLetter(): Promise<Record<string, unknown> | null> {
    const channel = await this.getChannel();
    const message = await channel.get(DEAD_LETTER_QUEUE, { noAck: true });
    return message ? JSON.parse(message.content.toString()) : null;
  }

  async close(): Promise<void> {
    this.closing = true;
    // Let messages being handled finish (up to 5 seconds) so they're acknowledged, not redelivered.
    const deadline = Date.now() + 5000;
    while (this.inFlight > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    try {
      await this.channel?.close();
      await this.connection?.close();
    } catch {
      // already closed
    }
  }
}

// ---------------------------------------------------------------------------
// In-memory (local development without RabbitMQ, and tests)
// ---------------------------------------------------------------------------
export class MemoryQueue implements QueueDriver {
  readonly kind = "memory" as const;
  private handler: QueueHandler | null = null;
  private pending: QueueMessage[] = [];
  private timers = new Set<NodeJS.Timeout>();
  readonly deadLetters: Array<QueueMessage & { reason: string }> = [];
  readonly published: Array<{ message: QueueMessage; delayMs: number }> = [];

  async publish(message: QueueMessage, delayMs = 0): Promise<void> {
    this.published.push({ message, delayMs });
    if (delayMs > 0) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.dispatch(message);
      }, delayMs);
      timer.unref?.();
      this.timers.add(timer);
      return;
    }
    this.dispatch(message);
  }

  private dispatch(message: QueueMessage) {
    if (!this.handler) {
      this.pending.push(message);
      return;
    }
    const handler = this.handler;
    setImmediate(() => {
      handler(message).catch((err) => {
        logger.error({ err }, "Worker crashed on message");
        this.deadLetters.push({ ...message, reason: String(err) });
      });
    });
  }

  async publishDeadLetter(message: QueueMessage, reason: string): Promise<void> {
    this.deadLetters.push({ ...message, reason });
  }

  async consume(handler: QueueHandler): Promise<void> {
    this.handler = handler;
    const backlog = this.pending.splice(0);
    backlog.forEach((message) => this.dispatch(message));
  }

  async ping() {
    return true;
  }

  async close() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
  }
}

let queue: QueueDriver | null = null;

export function getQueue(): QueueDriver {
  if (!queue) {
    queue = env.QUEUE_DRIVER === "memory" ? new MemoryQueue() : new RabbitQueue(env.RABBITMQ_URL, env.WORKER_PREFETCH);
  }
  return queue;
}

/** For tests. */
export function setQueue(driver: QueueDriver) {
  queue = driver;
}
