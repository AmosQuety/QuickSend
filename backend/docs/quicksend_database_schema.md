# QuickSend — Database Schema Design

---

## Overview

This document describes the recommended relational database schema for the QuickSend notification platform. The schema supports multi-channel notifications, template management, delivery tracking, user preferences, and system reliability features such as idempotency and retries.

**Database:** PostgreSQL

---

## Core Tables

### `users`
```sql
id                 UUID          PRIMARY KEY
email              VARCHAR       NOT NULL UNIQUE
phone_number       VARCHAR
preferred_language VARCHAR       DEFAULT 'en'
created_at         TIMESTAMP     DEFAULT now()
```

---

### `applications`
> Required for multi-tenant support, per-app rate limiting, and API key authentication.
```sql
id           UUID          PRIMARY KEY
name         VARCHAR       NOT NULL
api_key      VARCHAR       NOT NULL UNIQUE  -- e.g. app_92XKJ
rate_limit   INTEGER       DEFAULT 1000     -- requests per minute
created_at   TIMESTAMP     DEFAULT now()
```

---

### `notification_events`
```sql
id           UUID          PRIMARY KEY
event_name   VARCHAR       NOT NULL UNIQUE  -- e.g. ORDER_SHIPPED
description  TEXT
created_at   TIMESTAMP     DEFAULT now()
```

---

### `notifications`
```sql
id             UUID          PRIMARY KEY
event_id       UUID          REFERENCES notification_events(id)
recipient_id   UUID          REFERENCES users(id)
channel        VARCHAR       NOT NULL  -- email | sms | push | inapp
status         VARCHAR       NOT NULL  -- pending | sent | failed
priority       VARCHAR       NOT NULL  -- immediate | transactional | batch
request_id     VARCHAR       UNIQUE    -- idempotency key
created_at     TIMESTAMP     DEFAULT now()
```

---

### `notification_templates`
```sql
id               UUID      PRIMARY KEY
event_name       VARCHAR   NOT NULL
channel          VARCHAR   NOT NULL  -- email | sms | push | inapp
language         VARCHAR   DEFAULT 'en'
template_content TEXT      NOT NULL
version          INTEGER   DEFAULT 1
created_at       TIMESTAMP DEFAULT now()
```
> Templates are selected based on `event_name + channel + language`.

---

### `notification_deliveries`
```sql
id                  UUID      PRIMARY KEY
notification_id     UUID      REFERENCES notifications(id)
provider_name       VARCHAR   NOT NULL  -- e.g. sendgrid, twilio
delivery_status     VARCHAR   NOT NULL  -- queued | sent | delivered | failed
provider_message_id VARCHAR             -- external reference ID
sent_at             TIMESTAMP
delivered_at        TIMESTAMP
```

---

### `user_notification_preferences`
```sql
id             UUID      PRIMARY KEY
user_id        UUID      REFERENCES users(id)
event_name     VARCHAR   NOT NULL
email_enabled  BOOLEAN   DEFAULT true
sms_enabled    BOOLEAN   DEFAULT false
push_enabled   BOOLEAN   DEFAULT true
inapp_enabled  BOOLEAN   DEFAULT true
updated_at     TIMESTAMP DEFAULT now()
```

---

### `provider_configs`
```sql
id                UUID      PRIMARY KEY
provider_name     VARCHAR   NOT NULL  -- sendgrid | twilio | firebase
channel           VARCHAR   NOT NULL  -- email | sms | push
api_key_reference VARCHAR   NOT NULL  -- reference to secrets manager, not raw key
is_active         BOOLEAN   DEFAULT true
created_at        TIMESTAMP DEFAULT now()
```

---

## Relationships

```
users ──────────────────► notifications (one-to-many)
notification_events ─────► notifications (one-to-many)
notifications ───────────► notification_deliveries (one-to-many)
users ───────────────────► user_notification_preferences (one-to-many)
applications ────────────► notifications (one-to-many, via api_key auth)
```

- **Users** receive many notifications
- **Each notification** references a triggering event
- **Templates** are selected based on `event + channel + language`
- **Deliveries** track every send attempt per notification
- **User preferences** determine which channels are active per event
- **Applications** are identified by `api_key` on every request (`x-api-key` header)
