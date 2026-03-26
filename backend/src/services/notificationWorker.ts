import { getQueueChannel } from "./queue";
import { supabase } from "./supabase";
import { dispatcher } from "./dispatcher";
import { renderTemplate } from "./templateService";
import { isChannelEnabled } from "./preferenceService";

const MAX_RETRIES = 3;

export async function startWorker() {
  const channel = await getQueueChannel();
  
  const priorities = ["immediate", "transactional", "batch"];
  const dlqName = "notifications.dead_letter";
  
  // Assert DLQ
  await channel.assertQueue(dlqName, { durable: true });

  for (const priority of priorities) {
    const queueName = `notifications.${priority}`;
    await channel.assertQueue(queueName, { durable: true });
    
    console.log(`[*] Waiting for messages in ${queueName}.`);
    
    channel.consume(queueName, async (msg: any) => {
      if (msg !== null) {
        const content = JSON.parse(msg.content.toString());
        const notificationId = content.notification_id;
        
        try {
          // 1. Fetch notification details
          const { data: notif, error: fetchError } = await supabase
            .from("notifications")
            .select("*")
            .eq("id", notificationId)
            .single();

          if (fetchError || !notif) {
            console.error(`[!] Notification ${notificationId} not found in DB`);
            channel.ack(msg);
            return;
          }

          // 2. Check User Preferences
          const enabled = await isChannelEnabled(notif.recipient_id, notif.event_name, notif.channel);
          if (!enabled) {
            console.log(`[x] Notification ${notificationId} skipped (Channel disabled by user)`);
            await supabase
              .from("notifications")
              .update({ status: "skipped", metadata: { reason: "disabled_by_user" } })
              .eq("id", notificationId);
            channel.ack(msg);
            return;
          }

          // 3. Fetch Template
          const { data: template, error: templateError } = await supabase
            .from("notification_templates")
            .select("template_content")
            .eq("event_name", notif.event_name)
            .eq("channel", notif.channel)
            .single();

          let body = "";
          if (template) {
            body = await renderTemplate(template.template_content, notif.data, notif.channel);
          } else {
            console.warn(`[!] No template found for ${notif.event_name} on ${notif.channel}. Using raw data.`);
            body = notif.data?.message || JSON.stringify(notif.data);
          }

          // 4. Mark as processing
          await supabase
            .from("notifications")
            .update({ status: "processing" })
            .eq("id", notificationId);

          // 5. Fetch Recipient details
          const { data: user, error: userError } = await supabase
            .from("users")
            .select("*")
            .eq("id", notif.recipient_id)
            .single();

          if (userError || !user) {
             throw new Error("Recipient details not found");
          }

          const recipient = notif.channel === "email" ? user.email : user.phone_number;
          if (!recipient) {
            throw new Error(`Recipient has no ${notif.channel} configured`);
          }

          // 6. Dispatch to Provider
          const provider = dispatcher.getProvider(notif.channel);
          
          if (!provider) {
            throw new Error(`No provider configured for channel: ${notif.channel}`);
          }

          const result = await provider.send(recipient, {
            ...notif.data,
            body
          });

          // 6. Update status
          if (result.success) {
            await supabase
              .from("notifications")
              .update({ 
                status: "sent",
                metadata: { provider: provider.name, messageId: result.messageId }
              })
              .eq("id", notificationId);
            
            console.log(`[x] Notification ${notificationId} sent via ${provider.name}`);
            channel.ack(msg);
          } else {
            throw new Error(result.error || "Provider failed to send");
          }

        } catch (error: any) {
          console.error(`[!] Error processing notification ${notificationId}:`, error.message);
          
          // 7. Get current retry count
          const { data: currentNotif } = await supabase
            .from("notifications")
            .select("retry_count")
            .eq("id", notificationId)
            .single();
          
          const nextRetry = (currentNotif?.retry_count || 0) + 1;

          if (nextRetry <= MAX_RETRIES) {
            // Exponential backoff: 1 min, 10 min, 60 min
            const backoff = [0, 60, 600, 3600][nextRetry];
            console.log(`[x] Scheduling retry ${nextRetry} for ${notificationId} in ${backoff}s`);
            
            await supabase
              .from("notifications")
              .update({ 
                status: "retrying", 
                retry_count: nextRetry,
                metadata: { last_error: error.message }
              })
              .eq("id", notificationId);

            // Publish back to queue after delay (Simulated for this implementation)
            setTimeout(() => {
              channel.sendToQueue(queueName, Buffer.from(JSON.stringify({ notification_id: notificationId })));
            }, backoff * 1000);
            
            channel.ack(msg);
          } else {
            // 8. Move to DLQ
            console.error(`[!!!] Notification ${notificationId} failed after ${MAX_RETRIES} retries. Moving to DLQ.`);
            
            await supabase
              .from("notifications")
              .update({ status: "failed", metadata: { error: error.message, final_fail: true } })
              .eq("id", notificationId);

            channel.sendToQueue(dlqName, msg.content, { persistent: true });
            channel.ack(msg);
          }
        }
      }
    });
  }
}
