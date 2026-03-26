# QuickSend — Production Concepts & System Architecture

---

## System Architecture Diagram

```
┌─────────────────────────────────────────────┐
│         Applications (Web / Mobile / Services)│
└────────────────────┬────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────┐
│         QuickSend SDK / API Gateway          │
│              x-api-key: app_XXXXX            │
└────────────────────┬────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────┐
│         Event Queue (Kafka / RabbitMQ)       │
│   IMMEDIATE | TRANSACTIONAL | BATCH lanes    │
└────────────────────┬────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────┐
│           Notification Engine                │
│  Identity Resolver + Preference Manager      │
└──────────┬──────────────────┬───────────────┘
           │                  │
           ▼                  ▼
┌──────────────────┐ ┌────────────────────────┐
│  Template Engine │ │   Provider Dispatcher   │
│  MJML + LiquidJS │ │  Email | SMS | Push     │
└──────────────────┘ └──────────┬─────────────┘
                                │
                    ┌───────────┼───────────┐
                    ▼           ▼           ▼
               SendGrid      Twilio     Firebase
               (Email)       (SMS)      (Push)
```

---

## Production-Grade Requirements

### 1. Application Registry (Multi-Tenancy)

Every notification request **must** include an API key header:

```http
x-api-key: app_92XKJ
```

**`applications` table:**
```sql
id           UUID    PRIMARY KEY
name         VARCHAR NOT NULL
api_key      VARCHAR NOT NULL UNIQUE
rate_limit   INTEGER DEFAULT 1000
created_at   TIMESTAMP DEFAULT now()
```

**This enables:**
- Multi-tenant support — multiple products on one QuickSend instance
- Security — unauthenticated requests are rejected at the gateway
- Per-app rate limiting — prevent one app from flooding the queue
- Usage analytics — track notification volume per application
- Billing — charge per app if QuickSend becomes a SaaS product

> ⚠️ Without the `applications` table and API key enforcement, QuickSend cannot scale across multiple products safely.

---

### 2. Priority Queue Lanes

| Lane | Events | SLA |
|---|---|---|
| `IMMEDIATE` | OTP, security alerts, login codes | < 1 second |
| `TRANSACTIONAL` | Order confirmations, payment receipts | < 5 seconds |
| `BATCH` | Marketing, newsletters | Best effort |

---

### 3. Reliability Stack

| Feature | Implementation |
|---|---|
| Retry logic | Exponential backoff on provider failure |
| Dead Letter Queue | Failed messages held for inspection |
| Idempotency | `request_id` field prevents duplicate sends |
| Delivery tracking | Full timeline: queued → sent → delivered |

---

### 4. Infrastructure

| Component | Technology |
|---|---|
| API Runtime | Node.js + TypeScript |
| Database | PostgreSQL |
| Cache + Rate Limiter | Redis |
| Message Queue | Kafka or RabbitMQ |
| Containers | Docker |
| Orchestration | Kubernetes |
| Email | SendGrid |
| SMS | Twilio |
| Push | Firebase FCM |
| Email Templates | MJML + LiquidJS |

---

### 5. Observability

- Structured logging (JSON) on every notification event
- Delivery timeline stored per notification in `notification_deliveries`
- Developer dashboard showing delivery rates, failures, and costs
- Dead Letter Queue dashboard for failed message review

---

## Key Design Decisions

1. **No direct provider calls from applications** — all messaging goes through QuickSend
2. **Event names as contracts** — `ORDER_SHIPPED`, `USER_REGISTERED`, `PASSWORD_RESET`
3. **Templates decouple content from code** — update copy without deploys
4. **User preferences respected at dispatch time** — not at trigger time
5. **Idempotency on every trigger** — safe to retry without duplicate sends
