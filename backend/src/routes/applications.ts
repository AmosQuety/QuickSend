import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { displayPrefix, generateApiKey, hashApiKey } from "../lib/apiKeys";
import { notFound } from "../lib/errors";
import { applicationsRepo } from "../db/repositories";
import { requireAdmin } from "../middlewares/auth";

/** Managing applications (tenants) needs the admin key. API keys are shown once, when created or rotated. */
const router = Router();
router.use(requireAdmin);

const createSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(["web", "mobile", "backend", "other"]).default("web"),
    rate_limit: z.number().int().min(1).max(1_000_000).default(1000)
  })
  .strict();

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    type: z.enum(["web", "mobile", "backend", "other"]).optional(),
    rate_limit: z.number().int().min(1).max(1_000_000).optional(),
    is_active: z.boolean().optional()
  })
  .strict();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await applicationsRepo.list());
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const apiKey = generateApiKey();
    const application = await applicationsRepo.create({
      ...input,
      api_key_hash: hashApiKey(apiKey),
      api_key_prefix: displayPrefix(apiKey)
    });
    res.status(201).json({ ...application, api_key: apiKey });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const application = await applicationsRepo.findById(String(req.params.id));
    if (!application) throw notFound("Application not found");
    res.json(application);
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const patch = updateSchema.parse(req.body);
    const application = await applicationsRepo.update(String(req.params.id), patch);
    if (!application) throw notFound("Application not found");
    res.json(application);
  })
);

// POST /:id/rotate-key: issue a new key; the old one stops working within 30 seconds (cache lifetime).
router.post(
  "/:id/rotate-key",
  asyncHandler(async (req, res) => {
    const apiKey = generateApiKey();
    const application = await applicationsRepo.update(String(req.params.id), {
      api_key_hash: hashApiKey(apiKey),
      api_key_prefix: displayPrefix(apiKey)
    });
    if (!application) throw notFound("Application not found");
    res.json({ ...application, api_key: apiKey });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const removed = await applicationsRepo.remove(String(req.params.id));
    if (!removed) throw notFound("Application not found");
    res.status(204).send();
  })
);

export default router;
