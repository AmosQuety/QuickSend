import { Twilio } from "twilio";
import { Provider, ProviderResponse } from "../../types/provider";
import { env } from "../../config/env";

export class TwilioProvider implements Provider {
  name = "twilio";
  channel = "sms" as const;
  private client: Twilio | null = null;

  constructor() {
    if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
      this.client = new Twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
    }
  }

  async send(recipient: string, data: any): Promise<ProviderResponse> {
    const from = env.TWILIO_MESSAGING_SERVICE_SID || env.TWILIO_PHONE_NUMBER;

    if (!this.client || !from) {
      return {
        success: false,
        error: "Twilio credentials or phone number/messaging service NOT configured",
        retryable: false
      };
    }

    try {
      const message = await this.client.messages.create({
        body: data.body || data.message || "New notification from QuickSend",
        from: from,
        to: recipient
      });

      return {
        success: true,
        messageId: message.sid,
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
