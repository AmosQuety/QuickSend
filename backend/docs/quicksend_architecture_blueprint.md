# QuickSend — Architecture Blueprint
> The Universal Communication Block

---

## System Overview

QuickSend is a centralized communication platform responsible for handling all outbound messaging across an organization's applications. It supports **email, SMS, push notifications, and in-app notifications** while ensuring consistent delivery logic, branding, and monitoring.

Applications integrate with QuickSend through APIs, SDKs, events, and UI components.

---

## Core Design Principles

| Principle | Description |
|---|---|
| **Loose Coupling** | Applications never talk directly to messaging providers |
| **Event-Driven Architecture** | Applications emit events like `USER_REGISTERED` or `ORDER_SHIPPED` |
| **Contract-First Development** | Integrations defined through OpenAPI and AsyncAPI |
| **Modular Monolith First** | System starts modular and evolves to microservices if needed |

---

## High-Level Architecture

```
Applications (Web / Mobile / Services)
          │
          ▼
  QuickSend SDK / API
          │
          ▼
  QuickSend Gateway
          │
          ▼
  Event Queue (Kafka / RabbitMQ)
          │
          ▼
  Notification Engine
       │        │
       ▼        ▼
Template    Provider
 Engine    Dispatcher
              │
              ▼
  Email / SMS / Push Providers
```

---

## Core Components

### QuickSend API
Receives notification triggers and publishes events to the queue.

### Identity Resolver
Converts `recipient_id` into contact details such as email address or phone number.

### Multi-Channel Dispatcher
Determines whether to send Email, SMS, Push, or In-App notification based on user preferences and event type.

### Provider Adapters
Interfaces to external services:
- **Email** — SendGrid
- **SMS** — Twilio
- **Push** — Firebase (FCM)

### Template Engine
Stores and renders reusable message templates using MJML + LiquidJS.

### Notification Preference Manager
Allows users to configure which notifications they receive and on which channels.

### Real-Time Feed Service
Pushes notifications to UI components using WebSockets or Server-Sent Events (SSE).

---

## Priority Queues

| Priority | Use Case |
|---|---|
| `IMMEDIATE` | OTP codes, login verification, security alerts |
| `TRANSACTIONAL` | Order confirmations, payment receipts |
| `BATCH` | Marketing campaigns, newsletters |

---

## Reliability Features

- **Dead Letter Queue** — captures failed messages for review/retry
- **Retry logic** — automatic retries when providers fail
- **Idempotency guard** — prevents duplicate notifications via `request_id`
- **Delivery timeline tracking** — full audit trail for every notification

---

## Developer Experience

- SDKs available for **Node.js**, **Python**, and **Go**
- Simple trigger API: `QuickSend.trigger('ORDER_SHIPPED', data)`
- **Sandbox mode** — test notifications without sending real messages
- **Developer dashboard** — monitor delivery success and costs

---

## Recommended Technology Stack

| Layer | Technology |
|---|---|
| Backend | Node.js + TypeScript |
| Message Queue | Kafka or RabbitMQ |
| Database | PostgreSQL |
| Caching / Rate Limiting | Redis |
| Email Templating | MJML + LiquidJS |
| Infrastructure | Docker + Kubernetes |
| Frontend Components | React |

---

## Repository Structure

```
quicksend/
├── apps/
│   ├── api/
│   └── workers/
├── modules/
│   ├── dispatcher/
│   ├── providers/
│   ├── templates/
│   ├── preferences/
│   └── inbox/
├── packages/
│   ├── sdk-node/
│   ├── sdk-python/
│   └── ui-react/
└── infrastructure/
    ├── docker/
    └── k8s/
```

---

## Summary

QuickSend is designed as a reusable communication platform that multiple applications can integrate with. It centralizes notification logic, improves reliability, reduces duplicate development work, and allows organizations to scale messaging infrastructure efficiently.
