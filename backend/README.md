# QuickSend Notification Platform

A robust, multi-tenant notification engine built for scale.

## Core Features
- **Multi-Channel**: Email (Resend), SMS (Twilio), In-App (WebSockets).
- **Template Engine**: MJML logic with LiquidJS dynamic variables.
- **Reliability**: Exponential backoff retries and Dead Letter Queues (DLQ).
- **Security**: API Key authentication and per-application rate limiting.
- **Real-Time**: In-App notifications via Socket.io.
- **Persistence**: Powered by Supabase.

## Tech Stack
- **Backend**: Node.js, Express, TypeScript
- **Database**: Supabase (PostgreSQL)
- **Caching/Rate Limiting**: Upstash Redis
- **Queueing**: CloudAMQP (RabbitMQ)
- **Email**: Resend
- **SMS**: Twilio

## Setup

1.  **Clone & Install**:
    ```bash
    npm install
    ```

2.  **Environment**:
    Populate `.env` with your Supabase, Redis, RabbitMQ, and provider credentials.

3.  **Database**:
    Run the SQL commands in `docs/quicksend_database_schema.md` (and the Phase 4-7 updates) in your Supabase SQL Editor.

4.  **Run Development**:
    ```bash
    npm run dev
    ```

5.  **Run Production (Docker)**:
    ```bash
    docker-compose up --build
    ```

## API Usage

### Trigger Notification
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/v1/notifications/trigger" `
  -Headers @{ "x-api-key" = "your_app_key" } `
  -ContentType "application/json" `
  -Body '{"event": "WELCOME", "recipient_id": "user_1", "channel": "email", "priority": "immediate", "data": {"name": "Alex"}}'
```

## Monitoring
Visit `/api/v1/health` to check the status of all connected services.
