import { describe, expect, it } from "vitest";
import { displayPrefix, generateApiKey, hashApiKey, looksLikeApiKey, safeEqual } from "../src/lib/apiKeys";
import { retryDelayMs, RETRY_DELAYS_MS } from "../src/lib/backoff";
import { createSubscriberToken, verifySubscriberToken } from "../src/lib/subscriberToken";
import { pickRetryDelay } from "../src/services/queue";
import { MemoryStore } from "../src/services/cache";

describe("API keys", () => {
  it("generates unique, recognisable keys", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a).not.toEqual(b);
    expect(a.startsWith("qs_live_")).toBe(true);
    expect(looksLikeApiKey(a)).toBe(true);
    expect(looksLikeApiKey("app_legacykey123")).toBe(true);
    expect(looksLikeApiKey("nope")).toBe(false);
    expect(looksLikeApiKey(undefined)).toBe(false);
  });

  it("hashes deterministically and shows only a prefix", () => {
    const key = generateApiKey();
    expect(hashApiKey(key)).toEqual(hashApiKey(key));
    expect(hashApiKey(key)).toHaveLength(64);
    expect(displayPrefix(key)).toHaveLength(12);
    expect(key.startsWith(displayPrefix(key))).toBe(true);
  });

  it("compares secrets safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("subscriber tokens", () => {
  const secret = "a-very-long-test-secret-value";

  it("round-trips", () => {
    const { token } = createSubscriberToken("app-1", "user-1", secret, 60);
    expect(verifySubscriberToken(token, secret)).toMatchObject({ app: "app-1", sub: "user-1" });
  });

  it("rejects a wrong secret, tampering and expiry", () => {
    const { token } = createSubscriberToken("app-1", "user-1", secret, 60);
    expect(verifySubscriberToken(token, "another-secret-value-123")).toBeNull();

    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ app: "app-1", sub: "admin", exp: 9999999999 })).toString("base64url");
    expect(verifySubscriberToken(`${forged}.${signature}`, secret)).toBeNull();
    expect(verifySubscriberToken(`${payload}.`, secret)).toBeNull();
    expect(verifySubscriberToken("garbage", secret)).toBeNull();
    expect(verifySubscriberToken(undefined, secret)).toBeNull();

    const later = Date.now() + 61_000;
    expect(verifySubscriberToken(token, secret, later)).toBeNull();
  });
});

describe("retry backoff", () => {
  it("grows and then stays at the last delay", () => {
    expect(retryDelayMs(1)).toBe(30_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(3)).toBe(600_000);
    expect(retryDelayMs(99)).toBe(RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);
    expect(retryDelayMs(0)).toBe(30_000);
  });

  it("rounds a delay up to a retry queue", () => {
    expect(pickRetryDelay(1)).toBe(30_000);
    expect(pickRetryDelay(30_000)).toBe(30_000);
    expect(pickRetryDelay(31_000)).toBe(120_000);
    expect(pickRetryDelay(10_000_000)).toBe(3_600_000);
  });
});

describe("MemoryStore", () => {
  it("counts within a window and expires", async () => {
    let clock = 1_000_000;
    const store = new MemoryStore(() => clock);
    expect(await store.incrementWithTtl("k", 60)).toBe(1);
    expect(await store.incrementWithTtl("k", 60)).toBe(2);
    clock += 61_000;
    expect(await store.incrementWithTtl("k", 60)).toBe(1);

    await store.set("x", "y", 1);
    expect(await store.get("x")).toBe("y");
    clock += 2000;
    expect(await store.get("x")).toBeNull();
  });
});
