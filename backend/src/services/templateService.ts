import { Liquid } from "liquidjs";
import mjml2html from "mjml";

const engine = new Liquid();

export async function renderTemplate(content: string, vars: any, channel: string): Promise<string> {
  // 1. Interpolate variables using LiquidJS
  const interpolated = await engine.parseAndRender(content, vars);

  // 2. If it's an email and has MJML tags, render it to HTML
  if (channel === "email" && interpolated.includes("<mjml>")) {
    const result = mjml2html(interpolated);
    if (result.errors.length > 0) {
      console.warn("[TemplateService] MJML rendering errors:", result.errors);
    }
    return result.html;
  }

  // 3. For other channels (SMS, Push) or plain HTML, return as is
  return interpolated;
}
