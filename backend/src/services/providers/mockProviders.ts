import { randomUUID } from "node:crypto";
import { logger } from "../../lib/logger";
import type { Channel, OutgoingMessage, Provider, ProviderResponse, ResolvedRecipient } from "../../types";

/**
 * Used when a channel's real provider has no credentials. It logs the message
 * instead of sending it, so the whole pipeline can be tried locally.
 */
export class MockProvider implements Provider {
  readonly name: string;
  readonly sent: Array<{ recipient: ResolvedRecipient; message: OutgoingMessage }> = [];

  constructor(readonly channel: Channel) {
    this.name = `mock-${channel}`;
  }

  async send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse> {
    this.sent.push({ recipient, message });
    logger.info(
      { channel: this.channel, to: recipient.address, subject: message.subject, notificationId: message.notificationId },
      `[${this.name}] message logged, not sent (no provider credentials configured)`
    );
    return { success: true, messageId: `mock_${randomUUID()}`, retryable: false };
  }
}
