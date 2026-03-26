# QuickSend ⚡️

A high-performance, multi-tenant notification platform designed for modern engineering teams.

## 🚀 Overview
QuickSend is a robust notification engine that centralizes all your communication channels into a single, scalable service. It supports Email (via Resend), SMS (via Twilio), In-App notifications, and WebSockets.

## 🛠 Tech Stack
- **Frontend**: React 19, Tailwind CSS v4, Vite, TanStack Query, Lucide Icons.
- **Backend**: Node.js, Express, TypeScript, Zod.
- **Infrastructure**: Supabase (PostgreSQL), Redis (Rate Limiting), RabbitMQ (Message Queuing).

## 📂 Project Structure
```text
QuickSend/
├── backend/       # Node.js + Express + TypeScript
├── frontend/      # React + Tailwind v4 + Vite
└── .github/       # CI/CD and DevOps workflows
```

## ⚙️ Getting Started

### 1. Backend Setup
1. `cd backend`
2. `npm install`
3. Configure `.env` (refer to `backend/.env.example` if available).
4. Run: `npm run dev`

### 2. Frontend Setup
1. `cd frontend`
2. `npm install`
3. Run: `npm run dev`

## 🛡 Security & Reliability
- **Rate Limiting**: Per-application rate limits managed through Redis.
- **Idempotency**: Message deduplication using `request_id`.
- **Error Handling**: Automated retries with exponential backoff and Dead Letter Queues (DLQ).
- **Multi-Tenancy**: Isolated application settings and API keys.

## 🤖 DevOps
- **Supabase Keep-Alive**: Includes a GitHub Action to prevent your database from being paused due to inactivity.

---
Built with ⚡️ by the QuickSend team.
