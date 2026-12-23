import { describe, expect, it } from "vitest";
import { fallbackMessage, renderTemplate, selectTemplate, validateTemplate } from "../src/services/templateService";
import type { Template } from "../src/types";

const template = (language: string, version = 1): Template => ({
  id: `${language}-${version}`,
  application_id: "app",
  event_name: "WELCOME",
  channel: "email",
  language,
  subject: null,
  template_content: language,
  version,
  is_active: true,
  created_at: ""
});

describe("selectTemplate", () => {
  const templates = [template("en"), template("fr"), template("sw")];

  it("prefers the exact language, then the base language, then English", () => {
    expect(selectTemplate(templates, "sw")?.language).toBe("sw");
    expect(selectTemplate(templates, "fr-CA")?.language).toBe("fr");
    expect(selectTemplate(templates, "de")?.language).toBe("en");
    expect(selectTemplate(templates, undefined)?.language).toBe("en");
    expect(selectTemplate([template("lg")], "de")?.language).toBe("lg");
    expect(selectTemplate([], "en")).toBeUndefined();
  });
});

describe("renderTemplate", () => {
  it("renders email HTML and escapes variables", async () => {
    const result = await renderTemplate(
      { template_content: "<p>Hello {{ name }}</p>", subject: "Hi {{ name }}" },
      { name: "<script>x</script>" },
      "email"
    );
    expect(result.isHtml).toBe(true);
    expect(result.body).toBe("<p>Hello &lt;script&gt;x&lt;/script&gt;</p>");
    expect(result.subject).toBe("Hi <script>x</script>");
  });

  it("compiles MJML to HTML", async () => {
    const result = await renderTemplate(
      {
        template_content: "<mjml><mj-body><mj-section><mj-column><mj-text>Order {{ order_id }}</mj-text></mj-column></mj-section></mj-body></mjml>",
        subject: null
      },
      { order_id: "ORD-1" },
      "email"
    );
    expect(result.isHtml).toBe(true);
    expect(result.body).toContain("<!doctype html>");
    expect(result.body).toContain("Order ORD-1");
  });

  it("renders plain text for SMS without escaping", async () => {
    const result = await renderTemplate(
      { template_content: "  Code: {{ code }} & more  ", subject: null },
      { code: "1234" },
      "sms"
    );
    expect(result).toEqual({ subject: undefined, body: "Code: 1234 & more", isHtml: false });
  });

  it("uses nested data and filters", async () => {
    const result = await renderTemplate(
      { template_content: "{{ subscriber.id | upcase }} owes {{ amount | default: 0 }}", subject: null },
      { subscriber: { id: "abc" } },
      "inapp"
    );
    expect(result.body).toBe("ABC owes 0");
  });
});

describe("fallbackMessage and validateTemplate", () => {
  it("falls back to data.message", () => {
    expect(fallbackMessage({ message: "Hi", subject: "S" })).toEqual({ subject: "S", body: "Hi", isHtml: false });
    expect(fallbackMessage({ other: 1 })).toBeNull();
  });

  it("reports parse errors", () => {
    expect(validateTemplate("Hello {{ name }}")).toBeNull();
    expect(validateTemplate("Hello {% if %}")).toMatch(/.+/);
    expect(validateTemplate("ok", "{{ unclosed")).toMatch(/.+/);
  });
});
