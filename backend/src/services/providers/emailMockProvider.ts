import { Provider, ProviderResponse } from "../../types/provider";

export class MockEmailProvider implements Provider {
  name = "mock-email";
  channel = "email" as const;

  async send(recipient: string, data: any): Promise<ProviderResponse> {
    console.log(`[MockEmailProvider] Sending email to ${recipient}...`);
    console.log(`[MockEmailProvider] Data:`, JSON.stringify(data, null, 2));
    
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500));
    
    return {
      success: true,
      messageId: `mock_msg_${Math.random().toString(36).substring(7)}`,
      retryable: false
    };
  }
}
