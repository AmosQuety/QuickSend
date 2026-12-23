import { createHmac } from "node:crypto";
import { safeEqual } from "./apiKeys";

/**
 * Subscriber tokens let a browser or mobile app read one subscriber's inbox and
 * listen for real-time notifications without ever holding the application's
 * secret API key. The application's backend asks QuickSend for a token, then
 * hands it to its own front end.
 *
 * Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256 signature)
 */
export type SubscriberTokenPayload = {
  app: string; // application id
  sub: string; // subscriber external id
  exp: number; // expiry, seconds since epoch
};

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSubscriberToken(
  applicationId: string,
  subscriberId: string,
  secret: string,
  ttlSeconds: number,
  now: number = Date.now()
): { token: string; expiresAt: string } {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payload: SubscriberTokenPayload = { app: applicationId, sub: subscriberId, exp };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { token: `${encoded}.${sign(encoded, secret)}`, expiresAt: new Date(exp * 1000).toISOString() };
}

export function verifySubscriberToken(
  token: string | undefined,
  secret: string,
  now: number = Date.now()
): SubscriberTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!safeEqual(sign(encoded, secret), signature)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SubscriberTokenPayload;
    if (typeof payload.app !== "string" || typeof payload.sub !== "string" || typeof payload.exp !== "number") {
      return null;
    }
    if (payload.exp * 1000 <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
