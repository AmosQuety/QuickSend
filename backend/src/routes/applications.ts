import { Router } from "express";
import { z } from "zod";
import { supabase } from "../services/supabase";
import { randomUUID } from "node:crypto";

const router = Router();

const applicationSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["web", "mobile", "other"]).default("web"),
});

// GET /api/v1/applications - List all applications
router.get("/", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("applications")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return res.status(200).json(data);
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/v1/applications - Create a new application
router.post("/", async (req, res) => {
  try {
    const { name, type } = applicationSchema.parse(req.body);
    const apiKey = `app_${randomUUID().replace(/-/g, "")}`;
    
    const { data, error } = await supabase
      .from("applications")
      .insert([{ name, type, api_key: apiKey }])
      .select()
      .single();

    if (error) throw error;
    return res.status(201).json(data);
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues });
    return res.status(500).json({ error: error.message });
  }
});

export default router;
