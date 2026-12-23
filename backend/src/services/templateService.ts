import { Liquid } from "liquidjs";
import mjml2html from "mjml";
import { logger } from "../lib/logger";
import type { Channel, Template } from "../types";

// HTML output escapes variables so data such as a user's name can't inject markup.
const htmlEngine = new Liquid({ outputEscape: "escape", cache: 500 });
const textEngine = new Liquid({ cache: 500 });

export type RenderedMessage = {
  subject?: string;
  body: string;
  isHtml: boolean;
};

export class TemplateRenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateRenderError";
  }
}

const looksLikeMjml = (content: string) => /<mjml[\s>]/i.test(content);
const looksLikeHtml = (content: string) => /<\/?[a-z][\s\S]*>/i.test(content);

/** Pick the best template: exact language, then the base language ("fr" for "fr-CA"), then English, then any. */
export function selectTemplate(templates: Template[], language: string | undefined): Template | undefined {
  if (templates.length === 0) return undefined;
  const wanted = (language || "en").toLowerCase();
  const base = wanted.split("-")[0];
  const byLanguage = (lang: string) => templates.find((t) => (t.language || "en").toLowerCase() === lang);
  return byLanguage(wanted) ?? byLanguage(base) ?? byLanguage("en") ?? templates[0];
}

export async function renderTemplate(
  template: Pick<Template, "template_content" | "subject">,
  variables: Record<string, unknown>,
  channel: Channel
): Promise<RenderedMessage> {
  try {
    if (channel === "email") {
      const subject = template.subject ? (await textEngine.parseAndRender(template.subject, variables)).trim() : undefined;
      const content = await htmlEngine.parseAndRender(template.template_content, variables);

      if (looksLikeMjml(content)) {
        const result = mjml2html(content, { validationLevel: "soft" });
        if (result.errors.length > 0) {
          logger.warn({ errors: result.errors.map((e) => e.formattedMessage) }, "MJML rendering warnings");
        }
        return { subject, body: result.html, isHtml: true };
      }

      return { subject, body: content, isHtml: looksLikeHtml(content) };
    }

    const body = (await textEngine.parseAndRender(template.template_content, variables)).trim();
    const subject = template.subject ? (await textEngine.parseAndRender(template.subject, variables)).trim() : undefined;
    return { subject, body, isHtml: false };
  } catch (error) {
    throw new TemplateRenderError(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Used when an event has no template: the trigger's `data.message` (and
 * `data.subject`) are sent as they are.
 */
export function fallbackMessage(data: Record<string, unknown>): RenderedMessage | null {
  const message = typeof data.message === "string" ? data.message : typeof data.body === "string" ? data.body : undefined;
  if (!message) return null;
  const subject = typeof data.subject === "string" ? data.subject : typeof data.title === "string" ? data.title : undefined;
  return { subject, body: message, isHtml: false };
}

/** Check that a template parses, so mistakes show up when it's saved rather than when it's sent. */
export function validateTemplate(content: string, subject?: string | null): string | null {
  try {
    textEngine.parse(content);
    if (subject) textEngine.parse(subject);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
