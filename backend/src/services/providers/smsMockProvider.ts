import { Provider, ProviderResponse } from "../../types/provider";

export class MockSMSProvider implements Provider {
  name = "mock-sms";
  channel = "sms" as const;

  async send(recipient: string, data: any): Promise<ProviderResponse> {
    console.log(`[MockSMSProvider] Sending SMS to ${recipient}...`);
    console.log(`[MockSMSProvider] Body: ${data.message || "New notification"}`);
    
    await new Promise(resolve => setTimeout(resolve, 300));
    
    return {
      success: true,
      messageId: `mock_sms_${Math.random().toString(36).substring(7)}`,
      retryable: false
    };
  }
}
