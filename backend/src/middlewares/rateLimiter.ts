import { Request, Response, NextFunction } from "express";
import { redis } from "../services/cache";
import { supabase } from "../services/supabase";

export async function rateLimiter(req: Request, res: Response, next: NextFunction) {
  const apiKey = req.headers["x-api-key"] as string;

  if (!apiKey) {
    return res.status(401).json({ error: "API Key required" });
  }

  try {
    // 1. Get application details (cached in Redis for 1 min to avoid DB spam)
    const cacheKey = `app_limit:${apiKey}`;
    let limitStr = await redis.get(cacheKey);
    let limit: number;

    if (!limitStr) {
      const { data: app, error } = await supabase
        .from("applications")
        .select("rate_limit")
        .eq("api_key", apiKey)
        .single();

      if (error || !app) {
        return res.status(401).json({ error: "Invalid API Key" });
      }

      limit = app.rate_limit || 1000;
      await redis.set(cacheKey, limit.toString(), "EX", 60);
    } else {
      limit = parseInt(limitStr);
    }

    // 2. Check current usage in Redis
    const usageKey = `usage:${apiKey}:${Math.floor(Date.now() / 60000)}`;
    const currentUsage = await redis.incr(usageKey);

    if (currentUsage === 1) {
      await redis.expire(usageKey, 60);
    }

    if (currentUsage > limit) {
      return res.status(429).json({ 
        error: "Rate limit exceeded", 
        limit, 
        current: currentUsage 
      });
    }

    next();
  } catch (error) {
    console.error("[RateLimiter] Error:", error);
    // On Redis error, allow request through (fail open)
    next();
  }
}
