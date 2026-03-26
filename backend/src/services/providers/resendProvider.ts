import { Resend } from "resend";
import { Provider, ProviderResponse } from "../../types/provider";
import { env } from "../../config/env";

export class ResendProvider implements Provider {
  name = "resend";
  channel = "email" as const;
  private client: Resend | null = null;

  constructor() {
    if (env.RESEND_API_KEY) {
      this.client = new Resend(env.RESEND_API_KEY);
    }
  }

  async send(recipient: string, data: any): Promise<ProviderResponse> {
    if (!this.client) {
      return {
        success: false,
        error: "Resend API key not configured",
        retryable: false
      };
    }

    try {
      const { data: resData, error } = await this.client.emails.send({
        from: "QuickSend <notifications@resend.dev>", // Default for free/testing
        to: recipient,
        subject: data.subject || "New Notification",
        html: data.html || `<p>${data.message || "No content provided."}</p>`
      });

      if (error) {
        return {
          success: false,
          error: error.message,
          retryable: true
        };
      }

      return {
        success: true,
        messageId: resData?.id,
        retryable: false
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        retryable: true
      };
    }
  }
}
