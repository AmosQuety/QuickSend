import { Provider } from "../types/provider";
import { MockEmailProvider } from "./providers/emailMockProvider";
import { ResendProvider } from "./providers/resendProvider";
import { MockSMSProvider } from "./providers/smsMockProvider";
import { TwilioProvider } from "./providers/twilioProvider";
import { InAppProvider } from "./providers/inAppProvider";
import { env } from "../config/env";

class ProviderDispatcher {
  private providers: Map<string, Provider> = new Map();

  constructor() {
    // Email channel
    if (env.RESEND_API_KEY) {
      this.registerProvider(new ResendProvider());
    } else {
      this.registerProvider(new MockEmailProvider());
    }

    // SMS channel
    if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_PHONE_NUMBER) {
      this.registerProvider(new TwilioProvider());
    } else {
      this.registerProvider(new MockSMSProvider());
    }

    // In-App Channel (always real-time via Socket.io)
    this.registerProvider(new InAppProvider());
  }

  registerProvider(provider: Provider) {
    this.providers.set(provider.channel, provider);
  }

  getProvider(channel: string): Provider | undefined {
    return this.providers.get(channel);
  }
}

export const dispatcher = new ProviderDispatcher();
