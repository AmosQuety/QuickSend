import { Router } from "express";
import { z } from "zod";
import { supabase } from "../services/supabase";

const router = Router();

const templateSchema = z.object({
  event_name: z.string().min(1),
  channel: z.enum(["email", "sms", "push", "inapp"]),
  template_content: z.string().min(1),
  language: z.string().default("en")
});

// GET /api/v1/templates - List templates
router.get("/", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("notification_templates")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/v1/templates - Create template
router.post("/", async (req, res) => {
  try {
    const payload = templateSchema.parse(req.body);
    const { data, error } = await supabase
      .from("notification_templates")
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    return res.status(201).json(data);
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues });
    return res.status(500).json({ error: error.message });
  }
});

// DELETE /api/v1/templates/:id - Delete template
router.delete("/:id", async (req, res) => {
  try {
    const { error } = await supabase
      .from("notification_templates")
      .delete()
      .eq("id", req.params.id);

    if (error) throw error;
    return res.status(204).send();
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
