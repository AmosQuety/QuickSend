import { Twilio } from "twilio";
import type { OutgoingMessage, Provider, ProviderResponse, ResolvedRecipient } from "../../types";

const SMS_MAX_LENGTH = 1600; // Twilio's limit for a concatenated message

export function isRetryableTwilioError(error: { status?: number }): boolean {
  if (typeof error.status !== "number") return true; // network error
  return error.status === 429 || error.status >= 500;
}

export class TwilioProvider implements Provider {
  readonly name = "twilio";
  readonly channel = "sms" as const;
  private client: Twilio;

  constructor(
    accountSid: string,
    authToken: string,
    private readonly sender: { messagingServiceSid?: string; from?: string }
  ) {
    this.client = new Twilio(accountSid, authToken);
  }

  async send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse> {
    const to = Array.isArray(recipient.address) ? recipient.address[0] : recipient.address;
    const body = message.body.length > SMS_MAX_LENGTH ? `${message.body.slice(0, SMS_MAX_LENGTH - 1)}…` : message.body;

    try {
      const sent = await this.client.messages.create({
        body,
        to,
        ...(this.sender.messagingServiceSid
          ? { messagingServiceSid: this.sender.messagingServiceSid }
          : { from: this.sender.from })
      });
      return { success: true, messageId: sent.sid, retryable: false };
    } catch (error) {
      const err = error as { message?: string; status?: number; code?: number };
      return {
        success: false,
        error: err.code ? `Twilio ${err.code}: ${err.message}` : err.message ?? String(error),
        retryable: isRetryableTwilioError(err)
      };
    }
  }
}
