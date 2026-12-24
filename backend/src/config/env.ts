import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim().length > 0 ? value : undefined));

const booleanFlag = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined || value === "") return fallback;
      return ["1", "true", "yes", "on"].includes(value.toLowerCase());
    });

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  // Comma separated list of origins allowed to call the API from a browser.
  // "*" allows any origin (handy locally, not recommended in production).
  CORS_ORIGINS: z.string().default("*"),

  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  // Secret for the dashboard and for managing applications. Send it as
  // `Authorization: Bearer <ADMIN_API_KEY>`.
  ADMIN_API_KEY: z.string().min(16, "ADMIN_API_KEY must be at least 16 characters"),

  // Secret used to sign subscriber tokens (in-app inbox and WebSocket access).
  SUBSCRIBER_TOKEN_SECRET: z.string().min(16, "SUBSCRIBER_TOKEN_SECRET must be at least 16 characters"),
  SUBSCRIBER_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24),

  // Leave REDIS_URL empty to use an in-memory rate limiter (single instance only).
  REDIS_URL: optionalString.pipe(z.string().url().optional()),

  // "rabbitmq" for production, "memory" for local development and tests.
  QUEUE_DRIVER: z.enum(["rabbitmq", "memory"]).default("rabbitmq"),
  RABBITMQ_URL: z.string().url().default("amqp://localhost:5672"),
  WORKER_PREFETCH: z.coerce.number().int().positive().default(10),
  MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),

  // Run the queue consumer inside the API process. Set to false when running
  // `npm run worker` as a separate process.
  RUN_WORKER_IN_API: booleanFlag(true),

  // Email (Resend)
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: z.string().default("QuickSend <notifications@resend.dev>"),

  // SMS (Twilio)
  TWILIO_ACCOUNT_SID: optionalString,
  TWILIO_AUTH_TOKEN: optionalString,
  TWILIO_PHONE_NUMBER: optionalString,
  TWILIO_MESSAGING_SERVICE_SID: optionalString,

  // Push (Firebase Cloud Messaging, HTTP v1). Paste the service account JSON,
  // either raw or base64 encoded.
  FCM_SERVICE_ACCOUNT_JSON: optionalString
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return parsed.data;
}

export const env = loadEnv();
