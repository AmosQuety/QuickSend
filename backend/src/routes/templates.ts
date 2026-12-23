import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { badRequest, notFound } from "../lib/errors";
import { templatesRepo } from "../db/repositories";
import { authenticateTenant } from "../middlewares/auth";
import { renderTemplate, validateTemplate } from "../services/templateService";
import { CHANNELS, type Application, type Channel } from "../types";

const router = Router();
router.use(authenticateTenant);

const eventName = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/, "event_name may only use letters, numbers and _ . : -");

const templateSchema = z
  .object({
    event_name: eventName,
    channel: z.enum(CHANNELS),
    language: z.string().trim().min(2).max(10).default("en"),
    subject: z.string().max(500).nullable().optional(),
    template_content: z.string().min(1).max(200_000)
  })
  .strict();

const updateSchema = templateSchema.pick({ subject: true, template_content: true }).partial().strict();

const previewSchema = z.object({
  channel: z.enum(CHANNELS),
  subject: z.string().max(500).nullable().optional(),
  template_content: z.string().min(1).max(200_000),
  data: z.record(z.string(), z.unknown()).default({})
});

function assertValid(content: string, subject?: string | null) {
  const error = validateTemplate(content, subject);
  if (error) throw badRequest(`Template does not parse: ${error}`);
}

/** Saving a template creates a new version and makes it the active one. */
async function saveVersion(
  application: Application,
  input: { event_name: string; channel: Channel; language: string; subject?: string | null; template_content: string }
) {
  assertValid(input.template_content, input.subject);
  const latest = await templatesRepo.latestVersion(application.id, input.event_name, input.channel, input.language);
  await templatesRepo.deactivate(application.id, input.event_name, input.channel, input.language);
  return templatesRepo.insert({
    application_id: application.id,
    event_name: input.event_name,
    channel: input.channel,
    language: input.language,
    subject: input.subject ?? null,
    template_content: input.template_content,
    version: latest + 1,
    is_active: true
  });
}

// GET /api/v1/templates?event_name=&channel=
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filters = z
      .object({ event_name: z.string().optional(), channel: z.enum(CHANNELS).optional() })
      .parse(req.query);
    res.json(await templatesRepo.list(req.tenant!.id, filters));
  })
);

// POST /api/v1/templates/preview: render without saving
router.post(
  "/preview",
  asyncHandler(async (req, res) => {
    const input = previewSchema.parse(req.body);
    assertValid(input.template_content, input.subject);
    const rendered = await renderTemplate(
      { template_content: input.template_content, subject: input.subject ?? null },
      input.data,
      input.channel
    );
    res.json(rendered);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const template = await templatesRepo.findById(req.tenant!.id, String(req.params.id));
    if (!template) throw notFound("Template not found");
    res.json(template);
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = templateSchema.parse(req.body);
    res.status(201).json(await saveVersion(req.tenant!, input));
  })
);

// PUT /api/v1/templates/:id: save changes as a new version
router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const current = await templatesRepo.findById(req.tenant!.id, String(req.params.id));
    if (!current) throw notFound("Template not found");
    const patch = updateSchema.parse(req.body);
    const saved = await saveVersion(req.tenant!, {
      event_name: current.event_name,
      channel: current.channel,
      language: current.language,
      subject: patch.subject !== undefined ? patch.subject : current.subject,
      template_content: patch.template_content ?? current.template_content
    });
    res.json(saved);
  })
);

// POST /api/v1/templates/:id/activate: roll back to (or forward to) this version
router.post(
  "/:id/activate",
  asyncHandler(async (req, res) => {
    const template = await templatesRepo.findById(req.tenant!.id, String(req.params.id));
    if (!template) throw notFound("Template not found");
    await templatesRepo.deactivate(req.tenant!.id, template.event_name, template.channel, template.language);
    res.json(await templatesRepo.update(req.tenant!.id, template.id, { is_active: true }));
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const removed = await templatesRepo.remove(req.tenant!.id, String(req.params.id));
    if (!removed) throw notFound("Template not found");
    res.status(204).send();
  })
);

export default router;
