import { env } from "../config/env";
import { logger } from "../lib/logger";
import type { Channel, Provider } from "../types";
import { FcmProvider, parseServiceAccount } from "./providers/fcmProvider";
import { InAppProvider } from "./providers/inAppProvider";
import { MockProvider } from "./providers/mockProviders";
import { ResendProvider } from "./providers/resendProvider";
import { TwilioProvider } from "./providers/twilioProvider";

export class ProviderRegistry {
  private providers = new Map<Channel, Provider>();

  register(provider: Provider) {
    this.providers.set(provider.channel, provider);
    return this;
  }

  get(channel: Channel): Provider | undefined {
    return this.providers.get(channel);
  }

  /** Which provider serves each channel, for the health endpoint and dashboard. */
  describe(): Record<string, string> {
    return Object.fromEntries([...this.providers.entries()].map(([channel, provider]) => [channel, provider.name]));
  }
}

export function buildDefaultRegistry(): ProviderRegistry {
  const registry = new ProviderRegistry();

  registry.register(
    env.RESEND_API_KEY ? new ResendProvider(env.RESEND_API_KEY, env.EMAIL_FROM) : new MockProvider("email")
  );

  const twilioSender = env.TWILIO_MESSAGING_SERVICE_SID || env.TWILIO_PHONE_NUMBER;
  registry.register(
    env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && twilioSender
      ? new TwilioProvider(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN, {
          messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
          from: env.TWILIO_PHONE_NUMBER
        })
      : new MockProvider("sms")
  );

  let push: Provider = new MockProvider("push");
  if (env.FCM_SERVICE_ACCOUNT_JSON) {
    try {
      push = new FcmProvider(parseServiceAccount(env.FCM_SERVICE_ACCOUNT_JSON));
    } catch (err) {
      logger.error({ err }, "FCM_SERVICE_ACCOUNT_JSON is invalid, push notifications will be logged only");
    }
  }
  registry.register(push);

  registry.register(new InAppProvider());

  return registry;
}

let registry: ProviderRegistry | null = null;

export function getProviders(): ProviderRegistry {
  if (!registry) registry = buildDefaultRegistry();
  return registry;
}

/** For tests. */
export function setProviders(next: ProviderRegistry) {
  registry = next;
}
