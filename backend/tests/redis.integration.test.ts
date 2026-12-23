import Redis from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { RedisStore } from "../src/services/cache";

// Runs only against a real Redis: REDIS_TEST_URL=redis://localhost:6379 npm test
const url = process.env.REDIS_TEST_URL;

describe.skipIf(!url)("RedisStore against a real Redis", () => {
  const client = url ? new Redis(url) : null;
  const store = client ? new RedisStore(client) : null;

  afterAll(async () => {
    await client?.quit();
  });

  it("counts and sets a TTL once", async () => {
    const key = `test:${Date.now()}`;
    expect(await store!.incrementWithTtl(key, 60)).toBe(1);
    expect(await store!.incrementWithTtl(key, 60)).toBe(2);
    const ttl = await client!.ttl(key);
    expect(ttl).toBeGreaterThan(55);
    expect(ttl).toBeLessThanOrEqual(60);
  });

  it("gets, sets and pings", async () => {
    await store!.set("test:k", "v", 5);
    expect(await store!.get("test:k")).toBe("v");
    await store!.del("test:k");
    expect(await store!.get("test:k")).toBeNull();
    expect(await store!.ping()).toBe(true);
  });
});
