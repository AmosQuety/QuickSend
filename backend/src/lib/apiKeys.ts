import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const API_KEY_PREFIX = "qs_live_";

export function generateApiKey(): string {
  return `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
}

export function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

/** A short, non-secret part of the key that is safe to show in the dashboard. */
export function displayPrefix(apiKey: string): string {
  return apiKey.slice(0, 12);
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Keys created before hashing started with `app_`; new keys start with `qs_live_`. */
export function looksLikeApiKey(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && (value.startsWith(API_KEY_PREFIX) || value.startsWith("app_"));
}
