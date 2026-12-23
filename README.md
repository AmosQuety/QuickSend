# QuickSend ⚡️

A multi-tenant notification platform: one API for **email, SMS, push and in-app** messages, with templates, subscriber preferences, retries, delivery tracking and a dashboard.

Your apps send an event (`ORDER_SHIPPED` for `user_123`). QuickSend picks the right templates, checks what the person has opted out of, renders the message in their language, sends it through the right provider, retries if the provider fails, and records every attempt.

## What's in the box

| Area | What it does |
|---|---|
| **Channels** | Email (Resend), SMS (Twilio), Push (Firebase Cloud Messaging), In-app (inbox + live Socket.IO). Without credentials, a channel logs messages instead of sending, so everything can be tried locally. |
| **Multi-tenancy** | Each application has its own API key (stored hashed), rate limit, templates, subscribers and history. |
| **Templates** | LiquidJS variables, MJML or HTML for email, per language with fallback, versioned with one-click rollback, live preview. |
| **Preferences** | Per subscriber and per event, plus a `*` default. Checked at send time. |
| **Reliability** | Priority lanes (immediate, transactional, batch), idempotency with `request_id`, retries with backoff that survive restarts (RabbitMQ TTL queues), a dead letter queue, and retry from the dashboard. |
| **Tracking** | Status per notification and a delivery timeline per attempt. Stats endpoint with daily volume and delivery rate. |
| **Dashboard** | Applications and keys, stats, activity log, template editor, subscribers, send-a-test. |
| **Developer platform** | OpenAPI document at `/api/v1/openapi.json`, a dependency-free Node/browser SDK in `sdk/node`. |

## Project structure

```text
QuickSend/
├── backend/                 # Node.js + Express + TypeScript API and worker
│   ├── src/
│   ├── supabase/migrations/ # Database schema (run once in Supabase)
│   └── tests/
├── frontend/                # React + Tailwind v4 + Vite dashboard
├── sdk/node/                # quicksend-node client
└── .github/workflows/       # CI and the Supabase keep-alive
```

## Getting started

### 1. Database
Open the Supabase SQL editor and run `backend/supabase/migrations/001_quicksend_schema.sql`.
It is safe to run on an existing QuickSend database: it upgrades the original tables in place, and hashes any existing API keys so they keep working.

### 2. Backend
```bash
cd backend
cp .env.example .env      # fill in Supabase, ADMIN_API_KEY and SUBSCRIBER_TOKEN_SECRET
npm install
npm run dev
```
For a quick local try without RabbitMQ or Redis, set `QUEUE_DRIVER=memory` and leave `REDIS_URL` empty.
With Docker, `docker compose up --build` in `backend/` starts the API, a separate worker, Redis and RabbitMQ.

### 3. Dashboard
```bash
cd frontend
npm install
npm run dev
```
Open the dashboard, go to **Settings**, enter the API URL and your `ADMIN_API_KEY`, then create an application under **Applications**. Its API key is shown once.

## Using the API

Every application request carries its key:

```bash
curl -X POST http://localhost:4000/api/v1/notifications/trigger \
  -H "x-api-key: $QUICKSEND_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "ORDER_SHIPPED",
    "recipient_id": "user_123",
    "request_id": "order-ORD-00231-shipped",
    "data": { "order_id": "ORD-00231" },
    "recipient": { "email": "amos@example.com" }
  }'
```

- Leave out `channel` to send on every channel that has an active template for the event, or pass `channel` / `channels`.
- Without a template, `data.message` (and `data.subject`) are sent as they are.
- Sending the same `request_id` again returns the original notifications (`200`, `duplicate: true`).

| Endpoint | Auth | Purpose |
|---|---|---|
| `POST /api/v1/notifications/trigger` | API key | Send |
| `GET /api/v1/notifications`, `GET /:id`, `POST /:id/retry` | API key | History, timeline, retry |
| `GET/POST/PUT/DELETE /api/v1/templates`, `POST /templates/preview`, `POST /templates/:id/activate` | API key | Templates |
| `PUT/GET/DELETE /api/v1/subscribers/:id`, `POST /subscribers/:id/token` | API key | Subscribers and inbox tokens |
| `GET/PUT /api/v1/subscribers/:id/preferences[/:event]` | API key | Preferences (`/users/...` also works) |
| `GET /api/v1/inbox/:id`, `POST /inbox/:id/read` | Subscriber token or API key | In-app inbox |
| `/api/v1/applications`, `/api/v1/admin/stats`, `/api/v1/admin/notifications` | Admin key | Operators and the dashboard |
| `GET /api/v1/health`, `GET /api/v1/openapi.json` | none | Health and API description |

The dashboard can act for any application with `Authorization: Bearer <ADMIN_API_KEY>` plus `x-application-id`.

### In-app notifications in your front end
Your server asks for a subscriber token (`POST /subscribers/:id/token`) and hands it to the browser. The browser reads the inbox with `x-subscriber-token` and listens live with Socket.IO: `io(QUICKSEND_URL, { auth: { token } }).on("notification", ...)`. The API key never reaches the browser.

## Scaling
- Run the worker separately: set `RUN_WORKER_IN_API=false` on the API and run `npm run worker` as many times as needed.
- With `REDIS_URL` set, rate limits are shared across API instances and in-app messages from separate workers reach every API instance's sockets.

## Tests
```bash
cd backend
npm test                                    # unit and API tests
REDIS_TEST_URL=redis://localhost:6379 \
RABBITMQ_TEST_URL=amqp://localhost:5672 npm test   # adds real Redis, RabbitMQ and end-to-end tests
```
CI runs both, plus the dashboard's lint and build, and applies the schema to a fresh Postgres twice.

## DevOps
- **Supabase keep-alive**: `.github/workflows/supabase-keep-alive.yml` pings Supabase every two days so the free tier isn't paused. It needs the `SUPABASE_URL` and `SUPABASE_ANON_KEY` repository secrets.
