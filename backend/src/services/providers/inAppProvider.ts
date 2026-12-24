import type { OutgoingMessage, Provider, ProviderResponse, ResolvedRecipient } from "../../types";
import { emitToSubscriber } from "../realtime";

/**
 * In-app notifications are stored as notification rows (that's the inbox) and
 * pushed live over Socket.IO to any connected client of that subscriber.
 */
export class InAppProvider implements Provider {
  readonly name = "inapp";
  readonly channel = "inapp" as const;

  async send(recipient: ResolvedRecipient, message: OutgoingMessage): Promise<ProviderResponse> {
    const subscriberId = Array.isArray(recipient.address) ? recipient.address[0] : recipient.address;
    try {
      const via = await emitToSubscriber(message.applicationId, subscriberId, {
        id: message.notificationId,
        event: message.event,
        subject: message.subject,
        body: message.body,
        data: message.data,
        created_at: new Date().toISOString()
      });
      return { success: true, messageId: `${via}:${message.notificationId}`, retryable: false };
    } catch (error) {
      // The notification is already in the inbox; a failed live push is not worth retrying.
      return { success: true, messageId: `stored:${message.notificationId}`, retryable: false, error: String(error) };
    }
  }
}
