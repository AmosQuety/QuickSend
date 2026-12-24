import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { asyncHandler } from "../lib/asyncHandler";
import { notFound } from "../lib/errors";
import { pageMeta, paginationSchema } from "../lib/pagination";
import { createSubscriberToken } from "../lib/subscriberToken";
import { preferencesRepo, subscribersRepo } from "../db/repositories";
import { authenticateTenant } from "../middlewares/auth";

/**
 * Subscribers are the people an application sends to, identified by the
 * application's own user id. Mounted at /api/v1/subscribers and, for the
 * original API, /api/v1/users.
 */
const router = Router();
router.use(authenticateTenant);

const subscriberSchema = z
  .object({
    email: z.string().email().nullable().optional(),
    phone_number: z
      .string()
      .regex(/^\+[1-9]\d{6,14}$/, "phone_number must be in E.164 format, e.g. +256700000000")
      .nullable()
      .optional(),
    push_tokens: z.array(z.string().min(1)).max(20).optional(),
    preferred_language: z.string().min(2).max(10).optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

const preferenceSchema = z
  .object({
    email_enabled: z.boolean().optional(),
    sms_enabled: z.boolean().optional(),
    push_enabled: z.boolean().optional(),
    inapp_enabled: z.boolean().optional()
  })
  .strict();

const userId = (params: Record<string, unknown>) => String(params.userId);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { limit, offset } = paginationSchema.parse(req.query);
    const { rows, total } = await subscribersRepo.list(req.tenant!.id, limit, offset);
    res.json({ data: rows, pagination: pageMeta(total, limit, offset) });
  })
);

router.put(
  "/:userId",
  asyncHandler(async (req, res) => {
    const patch = subscriberSchema.parse(req.body ?? {});
    const subscriber = await subscribersRepo.upsert(req.tenant!.id, userId(req.params), patch);
    res.json(subscriber);
  })
);

router.get(
  "/:userId",
  asyncHandler(async (req, res) => {
    const subscriber = await subscribersRepo.find(req.tenant!.id, userId(req.params));
    if (!subscriber) throw notFound("Subscriber not found");
    res.json(subscriber);
  })
);

router.delete(
  "/:userId",
  asyncHandler(async (req, res) => {
    const removed = await subscribersRepo.remove(req.tenant!.id, userId(req.params));
    if (!removed) throw notFound("Subscriber not found");
    res.status(204).send();
  })
);

// POST /:userId/token: a short-lived token the application's front end uses for the inbox and live updates.
router.post(
  "/:userId/token",
  asyncHandler(async (req, res) => {
    const ttl = z
      .object({ ttl_seconds: z.coerce.number().int().min(60).max(60 * 60 * 24 * 30).optional() })
      .parse(req.body ?? {}).ttl_seconds;
    const result = createSubscriberToken(
      req.tenant!.id,
      userId(req.params),
      env.SUBSCRIBER_TOKEN_SECRET,
      ttl ?? env.SUBSCRIBER_TOKEN_TTL_SECONDS
    );
    res.status(201).json({ token: result.token, expires_at: result.expiresAt });
  })
);

router.get(
  "/:userId/preferences",
  asyncHandler(async (req, res) => {
    res.json(await preferencesRepo.listForUser(req.tenant!.id, userId(req.params)));
  })
);

// PUT /:userId/preferences/:eventName ("*" sets the default for every event)
router.put(
  "/:userId/preferences/:eventName",
  asyncHandler(async (req, res) => {
    const patch = preferenceSchema.parse(req.body ?? {});
    const saved = await preferencesRepo.upsert(req.tenant!.id, userId(req.params), String(req.params.eventName), patch);
    res.json(saved);
  })
);

export default router;
