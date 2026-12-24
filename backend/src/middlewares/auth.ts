import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { hashApiKey, looksLikeApiKey, safeEqual } from "../lib/apiKeys";
import { forbidden, unauthorized } from "../lib/errors";
import { verifySubscriberToken } from "../lib/subscriberToken";
import { applicationsRepo } from "../db/repositories";
import { store } from "../services/cache";
import type { Application } from "../types";

const APP_CACHE_TTL_SECONDS = 30;

function bearerToken(req: Request): string | undefined {
  const header = req.header("authorization");
  if (!header) return undefined;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token.trim() : undefined;
}

export function isAdminRequest(req: Request): boolean {
  const token = bearerToken(req);
  return token !== undefined && safeEqual(token, env.ADMIN_API_KEY);
}

/** Looks up an application by API key, with a short cache to spare the database. */
export async function applicationForKey(apiKey: string): Promise<Application | null> {
  const hash = hashApiKey(apiKey);
  const cacheKey = `app_by_key:${hash}`;

  try {
    const cached = await store.get(cacheKey);
    if (cached) return JSON.parse(cached) as Application;
  } catch {
    // Cache trouble should never block a request.
  }

  const application = await applicationsRepo.findByKeyHash(hash);
  if (application) {
    try {
      await store.set(cacheKey, JSON.stringify(application), APP_CACHE_TTL_SECONDS);
    } catch {
      // ignore
    }
  }
  return application;
}

export async function forgetCachedKey(apiKeyHash: string): Promise<void> {
  try {
    await store.del(`app_by_key:${apiKeyHash}`);
  } catch {
    // ignore
  }
}

/** Only the admin key (dashboard / operators) may pass. */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!isAdminRequest(req)) return next(unauthorized("Admin key required"));
  req.isAdmin = true;
  next();
}

/**
 * Resolves which application a request acts for. Accepts either:
 *  - `x-api-key: <application key>` (how applications integrate), or
 *  - `Authorization: Bearer <ADMIN_API_KEY>` plus `x-application-id: <id>` (the dashboard).
 */
export async function authenticateTenant(req: Request, _res: Response, next: NextFunction) {
  try {
    const apiKey = req.header("x-api-key");

    if (apiKey !== undefined) {
      if (!looksLikeApiKey(apiKey)) return next(unauthorized("Invalid API key"));
      const application = await applicationForKey(apiKey);
      if (!application) return next(unauthorized("Invalid API key"));
      if (!application.is_active) return next(forbidden("This application is disabled"));
      req.tenant = application;
      return next();
    }

    if (isAdminRequest(req)) {
      const applicationId = req.header("x-application-id");
      if (!applicationId) return next(unauthorized("x-application-id header required with the admin key"));
      const application = await applicationsRepo.findById(applicationId);
      if (!application) return next(unauthorized("Unknown application"));
      req.tenant = application;
      req.isAdmin = true;
      return next();
    }

    return next(unauthorized("Missing x-api-key header"));
  } catch (error) {
    next(error);
  }
}

/**
 * For inbox routes used by end users' browsers: accepts a subscriber token
 * (`x-subscriber-token` header or `?token=`), or falls back to normal tenant auth.
 * The `:userId` route parameter must match the token's subscriber.
 */
export async function authenticateSubscriberOrTenant(req: Request, res: Response, next: NextFunction) {
  const token = req.header("x-subscriber-token") ?? (typeof req.query.token === "string" ? req.query.token : undefined);

  if (!token) return authenticateTenant(req, res, next);

  try {
    const payload = verifySubscriberToken(token, env.SUBSCRIBER_TOKEN_SECRET);
    if (!payload) return next(unauthorized("Invalid or expired subscriber token"));

    const userId = req.params.userId;
    if (userId && userId !== payload.sub) return next(forbidden("Token does not belong to this subscriber"));

    const application = await applicationsRepo.findById(payload.app);
    if (!application || !application.is_active) return next(unauthorized("Unknown application"));

    req.tenant = application;
    req.subscriberId = payload.sub;
    next();
  } catch (error) {
    next(error);
  }
}
