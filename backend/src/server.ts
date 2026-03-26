import http from "http";
import { Server } from "socket.io";
import app from "./app";
import { env } from "./config/env";
import { startWorker } from "./services/notificationWorker";

const port = env.PORT;

const server = http.createServer(app);
export const io = new Server(server, {
  cors: {
    origin: "*",
  }
});

io.on("connection", (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);
  
  socket.on("join", (userId: string) => {
    socket.join(userId);
    console.log(`[Socket] User ${userId} joined room`);
  });

  socket.on("disconnect", () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

server.listen(port, () => {
  console.log(`QuickSend API listening on port ${port}`);
  
  startWorker().catch(err => {
    console.error("Failed to start notification worker:", err);
  });
});
