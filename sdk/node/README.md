# quicksend-node

A small, dependency-free client for the QuickSend API. Works in Node.js 18+ (server) and in browsers (inbox only).

```bash
npm run build   # compiles to dist/
```

## Server

```ts
import { QuickSend } from "quicksend-node";

const quicksend = new QuickSend({
  apiKey: process.env.QUICKSEND_API_KEY!,
  baseUrl: "https://your-quicksend.example.com"
});

// Save contact details once
await quicksend.subscribers.upsert("user_123", { email: "amos@example.com", phone_number: "+256700000000" });

// Send. With request_id, a retry can never send twice.
await quicksend.trigger({
  event: "ORDER_SHIPPED",
  recipient_id: "user_123",
  request_id: `order-shipped-${orderId}`,
  data: { order_id: orderId }
});

// Let the user turn SMS off for everything
await quicksend.preferences.set("user_123", "*", { sms_enabled: false });

// Give the user's browser a token for their inbox
const { token } = await quicksend.subscribers.createToken("user_123");
```

## Browser

```ts
import { QuickSendInbox } from "quicksend-node";
import { io } from "socket.io-client";

const inbox = new QuickSendInbox({ baseUrl, subscriberId: "user_123", token });
const { notifications, unread_count } = await inbox.list();
await inbox.markAllRead();

io(baseUrl, { auth: { token } }).on("notification", (n) => showToast(n.subject, n.body));
```
