import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";

import { env } from "./config/env";
import { logger } from "./lib/logger";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { openApiDocument } from "./openapi";
import adminRoutes from "./routes/admin";
import applicationsRoutes from "./routes/applications";
import healthRoutes from "./routes/health";
import inboxRoutes from "./routes/inbox";
import notificationRoutes from "./routes/notifications";
import subscriberRoutes from "./routes/subscribers";
import templateRoutes from "./routes/templates";

export function corsOrigins(): string[] | "*" {
  const value = env.CORS_ORIGINS.trim();
  if (value === "*" || value === "") return "*";
  return value.split(",").map((origin) => origin.trim()).filter(Boolean);
}

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins(),
      allowedHeaders: ["Content-Type", "Authorization", "x-api-key", "x-application-id", "x-subscriber-token"],
      exposedHeaders: ["X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"]
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers["x-request-id"] as string) || randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/api/v1/health" }
    })
  );

  app.get("/", (_req, res) => {
    res.json({ name: "QuickSend", docs: "/api/v1/openapi.json", health: "/api/v1/health" });
  });
  app.get("/api/v1/openapi.json", (_req, res) => {
    res.json(openApiDocument);
  });

  app.use("/api/v1", healthRoutes);
  app.use("/api/v1/notifications", notificationRoutes);
  app.use("/api/v1/inbox", inboxRoutes);
  app.use("/api/v1/templates", templateRoutes);
  app.use("/api/v1/subscribers", subscriberRoutes);
  app.use("/api/v1/users", subscriberRoutes); // original path, kept working
  app.use("/api/v1/applications", applicationsRoutes);
  app.use("/api/v1/admin", adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp();
