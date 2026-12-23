import { createSign } from "node:crypto";
import type { OutgoingMessage, Provider, ProviderResponse, ResolvedRecipient } from "../../types";

/**
 * Push notifications through Firebase Cloud Messaging (HTTP v1 API), using a
 * service account. No Firebase SDK needed: we sign the OAuth token request
 * ourselves and call the REST API.
 */
export type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

export function parseServiceAccount(raw: string): ServiceAccount {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(text);
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error("FCM_SERVICE_ACCOUNT_JSON must contain project_id, client_email and private_key");
  }
  return { project_id: parsed.project_id, client_email: parsed.client_email, private_key: parsed.private_key };
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

/** FCM data values must be strings. */
export function toStringMap(data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    out[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return out;
}

export class FcmProvider implements Provider {
  readonly name = "fcm";
  readonly channel = "push" as const;
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly account: ServiceAccount, private readonly fetchImpl: typeof fetch = fetch) {}

  private signedAssertion(now: number): string {
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const claims = Buffer.from(
      JSON.stringify({ iss: this.account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })
    ).toString("base64url");
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claims}`);
    return `${header}.${claims}.${signer.sign(this.account.private_key, "base64url")}`;
  }

  private async token(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) return this.accessToken.value;

    const now = Math.floor(Date.now() / 1000);
    const response = await this.fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: this.signedAssertion(now)
      })
    });

    if (!response.ok) throw new Error(`FCM auth failed with ${response.status}`);
    const json = (await response.json()) as { access_token: string; expires_in: number };
    this.accessToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  async send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse> {
    const tokens = Array.isArray(recipient.address) ? recipient.address : [recipient.address];

    let accessToken: string;
    try {
      accessToken = await this.token();
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error), retryable: true };
    }

    const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`;
    const results = await Promise.all(
      tokens.map(async (token) => {
        try {
          const response = await this.fetchImpl(url, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              message: {
                token,
                notification: { title: message.subject ?? "", body: message.body },
                data: toStringMap({ ...message.data, notification_id: message.notificationId, event: message.event })
              }
            })
          });
          if (response.ok) {
            const json = (await response.json()) as { name?: string };
            return { ok: true as const, id: json.name };
          }
          return { ok: false as const, status: response.status, text: await response.text() };
        } catch (error) {
          return { ok: false as const, status: 0, text: error instanceof Error ? error.message : String(error) };
        }
      })
    );

    const delivered = results.filter((r) => r.ok);
    if (delivered.length > 0) {
      return { success: true, messageId: delivered.map((r) => (r.ok ? r.id : "")).join(","), retryable: false };
    }

    const failures = results.filter((r): r is { ok: false; status: number; text: string } => !r.ok);
    const retryable = failures.some((f) => f.status === 0 || f.status === 429 || f.status >= 500);
    return {
      success: false,
      error: `FCM rejected all ${tokens.length} device token(s): ${failures.map((f) => f.status).join(", ")}`,
      retryable
    };
  }
}
