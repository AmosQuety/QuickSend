// Runs before every test file, before any source module reads the environment.
process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "http://localhost:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.ADMIN_API_KEY = "test-admin-key-0123456789";
process.env.SUBSCRIBER_TOKEN_SECRET = "test-subscriber-secret-0123456789";
process.env.QUEUE_DRIVER = "memory";
process.env.REDIS_URL = "";
process.env.RUN_WORKER_IN_API = "false";
process.env.RESEND_API_KEY = "";
process.env.TWILIO_ACCOUNT_SID = "";
process.env.FCM_SERVICE_ACCOUNT_JSON = "";
