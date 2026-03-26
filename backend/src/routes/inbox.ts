import { Router } from "express";
import { supabase } from "../services/supabase";

const router = Router();

// GET /api/v1/inbox/:userId - Fetch in-app notifications
router.get("/:userId", async (req, res) => {
  const { userId } = req.params;
  const { limit = 20, offset = 0 } = req.query;

  try {
    const { data, error, count } = await supabase
      .from("notifications")
      .select("*", { count: "exact" })
      .eq("recipient_id", userId)
      .eq("channel", "inapp")
      .order("created_at", { ascending: false })
      .range(Number(offset), Number(offset) + Number(limit) - 1);

    if (error) throw error;

    return res.status(200).json({
      notifications: data,
      pagination: {
        total: count,
        limit: Number(limit),
        offset: Number(offset)
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// PATCH /api/v1/inbox/:id/read - Mark notification as read
router.patch("/:id/read", async (req, res) => {
  const { id } = req.params;

  try {
    const { data, error } = await supabase
      .from("notifications")
      .update({ metadata: { read: true, read_at: new Date().toISOString() } })
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
