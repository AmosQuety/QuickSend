import { Resend } from "resend";
import type { OutgoingMessage, Provider, ProviderResponse, ResolvedRecipient } from "../../types";

type ResendLikeError = { message: string; name?: string; statusCode?: number | null };

const NON_RETRYABLE = new Set(["validation_error", "missing_required_field", "invalid_from_address", "invalid_access", "restricted_api_key", "missing_api_key", "invalid_api_key"]);

export function isRetryableResendError(error: ResendLikeError): boolean {
  if (error.name && NON_RETRYABLE.has(error.name)) return false;
  if (typeof error.statusCode === "number") return error.statusCode === 429 || error.statusCode >= 500;
  return true;
}

export class ResendProvider implements Provider {
  readonly name = "resend";
  readonly channel = "email" as const;
  private client: Resend;

  constructor(apiKey: string, private readonly from: string) {
    this.client = new Resend(apiKey);
  }

  async send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse> {
    const to = Array.isArray(recipient.address) ? recipient.address : [recipient.address];
    const subject = message.subject || "New notification";

    try {
      const { data, error } = await this.client.emails.send({
        from: this.from,
        to,
        subject,
        ...(message.isHtml ? { html: message.body } : { text: message.body }),
        headers: { "X-QuickSend-Notification": message.notificationId }
      });

      if (error) {
        return { success: false, error: error.message, retryable: isRetryableResendError(error as ResendLikeError) };
      }

      return { success: true, messageId: data?.id, retryable: false };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error), retryable: true };
    }
  }
}
