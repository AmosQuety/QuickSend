import { supabase } from "./supabase";

export async function isChannelEnabled(userId: string, eventName: string, channel: string): Promise<boolean> {
  // 1. Fetch preferences from DB
  const { data: pref, error } = await supabase
    .from("user_notification_preferences")
    .select("*")
    .eq("user_id", userId)
    .eq("event_name", eventName)
    .single();

  if (error || !pref) {
    // Default to true if no preference is set
    return true;
  }

  // 2. Map channel to the correct boolean field
  switch (channel) {
    case "email": return pref.email_enabled;
    case "sms": return pref.sms_enabled;
    case "push": return pref.push_enabled;
    case "inapp": return pref.inapp_enabled;
    default: return true;
  }
}
