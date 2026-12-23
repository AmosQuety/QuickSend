import { preferencesRepo } from "../db/repositories";
import type { Channel, PreferenceRow } from "../types";

const FIELD: Record<Channel, keyof Pick<PreferenceRow, "email_enabled" | "sms_enabled" | "push_enabled" | "inapp_enabled">> = {
  email: "email_enabled",
  sms: "sms_enabled",
  push: "push_enabled",
  inapp: "inapp_enabled"
};

/** Wildcard event name: a preference saved for "*" applies to every event without its own preference. */
export const ALL_EVENTS = "*";

export function channelAllowed(preference: PreferenceRow | null | undefined, channel: Channel): boolean {
  if (!preference) return true;
  return preference[FIELD[channel]] !== false;
}

/** Preferences are checked at send time, so a change takes effect for queued messages too. */
export async function isChannelEnabled(applicationId: string, userId: string, eventName: string, channel: Channel): Promise<boolean> {
  const specific = await preferencesRepo.find(applicationId, userId, eventName);
  if (specific) return channelAllowed(specific, channel);
  const global = await preferencesRepo.find(applicationId, userId, ALL_EVENTS);
  return channelAllowed(global, channel);
}
