import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger";
import { store } from "../services/cache";

const WINDOW_SECONDS = 60;

/**
 * Fixed one-minute window per application, using the application's
 * `rate_limit` (requests per minute). Must run after `authenticateTenant`.
 * If the store is unreachable the request is let through (fail open), so a
 * Redis outage never stops notifications.
 */
export async function rateLimiter(req: Request, res: Response, next: NextFunction) {
  const application = req.tenant;
  if (!application) return next();

  const limit = application.rate_limit > 0 ? application.rate_limit : 1000;
  const windowStart = Math.floor(Date.now() / (WINDOW_SECONDS * 1000));
  const resetAt = (windowStart + 1) * WINDOW_SECONDS;

  try {
    const used = await store.incrementWithTtl(`rate:${application.id}:${windowStart}`, WINDOW_SECONDS);

    res.setHeader("X-RateLimit-Limit", String(limit));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, limit - used)));
    res.setHeader("X-RateLimit-Reset", String(resetAt));

    if (used > limit) {
      res.setHeader("Retry-After", String(Math.max(1, resetAt - Math.floor(Date.now() / 1000))));
      return res.status(429).json({ error: "Rate limit exceeded", limit });
    }
  } catch (err) {
    logger.warn({ err }, "Rate limiter store unavailable, letting the request through");
  }

  next();
}
