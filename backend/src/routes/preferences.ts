import { Router } from "express";
import { z } from "zod";
import { supabase } from "../services/supabase";

const router = Router();

const preferenceSchema = z.object({
  email_enabled: z.boolean().optional(),
  sms_enabled: z.boolean().optional(),
  push_enabled: z.boolean().optional(),
  inapp_enabled: z.boolean().optional()
});

// GET /api/v1/users/:userId/preferences - Fetch all preferences for a user
router.get("/:userId/preferences", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("user_notification_preferences")
      .select("*")
      .eq("user_id", req.params.userId);

    if (error) throw error;
    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// PUT /api/v1/users/:userId/preferences/:eventName - Update preference for an event
router.put("/:userId/preferences/:eventName", async (req, res) => {
  try {
    const payload = preferenceSchema.parse(req.body);
    const { data, error } = await supabase
      .from("user_notification_preferences")
      .upsert({
        user_id: req.params.userId,
        event_name: req.params.eventName,
        ...payload,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) throw error;
    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
