import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import { verifySubscriberToken } from "../lib/subscriberToken";
import { RedisStore, store } from "./cache";

/**
 * Real-time delivery for the in-app channel.
 *
 * Browsers connect with Socket.IO and a subscriber token:
 *   io(QUICKSEND_URL, { auth: { token } })
 * and receive "notification" events for that subscriber only.
 *
 * When the worker runs as its own process it has no sockets, so it publishes
 * to Redis and every API process relays the event to its connected clients.
 */
const REDIS_CHANNEL = "quicksend:realtime";

let io: Server | null = null;

export type RealtimePayload = {
  id: string;
  event: string;
  subject?: string;
  body: string;
  data: Record<string, unknown>;
  created_at: string;
};

const room = (applicationId: string, subscriberId: string) => `${applicationId}:${subscriberId}`;

export function attachRealtime(server: HttpServer, corsOrigins: string[] | "*"): Server {
  io = new Server(server, { cors: { origin: corsOrigins } });

  io.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ?? (socket.handshake.query?.token as string | undefined);
    const payload = verifySubscriberToken(token, env.SUBSCRIBER_TOKEN_SECRET);
    if (!payload) return next(new Error("unauthorized"));
    socket.data.applicationId = payload.app;
    socket.data.subscriberId = payload.sub;
    next();
  });

  io.on("connection", (socket) => {
    socket.join(room(socket.data.applicationId, socket.data.subscriberId));
    logger.debug({ subscriber: socket.data.subscriberId }, "Realtime client connected");
  });

  if (store instanceof RedisStore) {
    const subscriber = store.client.duplicate();
    subscriber.subscribe(REDIS_CHANNEL).catch((err) => logger.error({ err }, "Realtime Redis subscribe failed"));
    subscriber.on("message", (_channel, raw) => {
      try {
        const { applicationId, subscriberId, payload } = JSON.parse(raw);
        io?.to(room(applicationId, subscriberId)).emit("notification", payload);
      } catch (err) {
        logger.warn({ err }, "Ignoring malformed realtime message");
      }
    });
  }

  return io;
}

/** Returns how the event was delivered, for the delivery timeline. */
export async function emitToSubscriber(
  applicationId: string,
  subscriberId: string,
  payload: RealtimePayload
): Promise<"socket" | "redis" | "stored"> {
  if (io) {
    io.to(room(applicationId, subscriberId)).emit("notification", payload);
    return "socket";
  }

  if (store instanceof RedisStore) {
    await store.client.publish(REDIS_CHANNEL, JSON.stringify({ applicationId, subscriberId, payload }));
    return "redis";
  }

  // No live connection possible; the message is still in the subscriber's inbox.
  return "stored";
}

export async function closeRealtime() {
  await io?.close();
  io = null;
}
