import pino from "pino";
import { env } from "../config/env";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
  base: { service: "quicksend" },
  redact: {
    paths: [
      "req.headers.authorization",
      'req.headers["x-api-key"]',
      'req.headers["x-subscriber-token"]',
      "*.api_key",
      "*.apiKey"
    ],
    censor: "[redacted]"
  }
});
