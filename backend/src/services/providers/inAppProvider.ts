import { Provider, ProviderResponse } from "../../types/provider";
import { io } from "../../server";

export class InAppProvider implements Provider {
  name = "in-app";
  channel = "inapp" as const;

  async send(recipient: string, data: any): Promise<ProviderResponse> {
    console.log(`[InAppProvider] Pushing real-time notification to user: ${recipient}`);
    
    // Emit to the user's private room
    io.to(recipient).emit("notification", {
      id: `inapp_${Math.random().toString(36).substring(7)}`,
      recipient,
      message: data.body || data.message || "New notification",
      data: data.data || {},
      created_at: new Date().toISOString()
    });

    return {
      success: true,
      messageId: `socket_${recipient}_${Date.now()}`,
      retryable: false
    };
  }
}
