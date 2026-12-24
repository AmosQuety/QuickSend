import Redis from "ioredis";
import { env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * A small key/value store used for rate limiting and short-lived caches.
 * Uses Redis when REDIS_URL is set, otherwise an in-memory map (fine for a
 * single instance and for tests, not for several API instances).
 */
export interface KeyValueStore {
  /** Increment a counter and return the new value. The key expires after ttlSeconds. */
  incrementWithTtl(key: string, ttlSeconds: number): Promise<number>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  ping(): Promise<boolean>;
  readonly kind: "redis" | "memory";
}

export class MemoryStore implements KeyValueStore {
  readonly kind = "memory" as const;
  private values = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  private read(key: string) {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.values.delete(key);
      return null;
    }
    return entry;
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const entry = this.read(key);
    const next = (entry ? Number(entry.value) : 0) + 1;
    this.values.set(key, {
      value: String(next),
      expiresAt: entry ? entry.expiresAt : this.now() + ttlSeconds * 1000
    });
    return next;
  }

  async get(key: string) {
    return this.read(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    this.values.set(key, { value, expiresAt: this.now() + ttlSeconds * 1000 });
  }

  async del(key: string) {
    this.values.delete(key);
  }

  async ping() {
    return true;
  }
}

export class RedisStore implements KeyValueStore {
  readonly kind = "redis" as const;

  constructor(readonly client: Redis) {}

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    // INCR and EXPIRE NX in one round trip, so a counter can never be left without a TTL.
    const results = await this.client.multi().incr(key).expire(key, ttlSeconds, "NX").exec();
    const value = results?.[0]?.[1];
    return typeof value === "number" ? value : Number(value);
  }

  async get(key: string) {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number) {
    await this.client.set(key, value, "EX", ttlSeconds);
  }

  async del(key: string) {
    await this.client.del(key);
  }

  async ping() {
    try {
      return (await this.client.ping()) === "PONG";
    } catch {
      return false;
    }
  }
}

function createStore(): KeyValueStore {
  if (!env.REDIS_URL) {
    if (env.NODE_ENV === "production") {
      logger.warn("REDIS_URL is not set: using an in-memory rate limiter, which only works for a single instance");
    }
    return new MemoryStore();
  }

  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false });
  client.on("error", (err) => logger.error({ err }, "Redis connection error"));
  return new RedisStore(client);
}

export const store: KeyValueStore = createStore();
