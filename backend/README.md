# QuickSend backend

Express + TypeScript API and notification worker. See the [main README](../README.md) for setup and the API overview, and `/api/v1/openapi.json` for the full API description.

```bash
npm run dev          # API (and worker, unless RUN_WORKER_IN_API=false)
npm run dev:worker   # worker on its own
npm test             # tests
npm run build && npm start
```

Configuration is documented in `.env.example`. The database schema is in `supabase/migrations/`.

Layout:
- `src/routes`: HTTP endpoints
- `src/services/notificationService.ts`: trigger (idempotency, fan-out to channels, queueing)
- `src/services/processor.ts`: what the worker does with one notification
- `src/services/queue.ts`: RabbitMQ lanes, delayed retries and the dead letter queue (plus an in-memory driver)
- `src/services/providers`: Resend, Twilio, Firebase, in-app and logging providers
- `src/db/repositories.ts`: all database access
