import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";

import healthRoutes from "./routes/health";
import notificationRoutes from "./routes/notifications";
import inboxRoutes from "./routes/inbox";
import templateRoutes from "./routes/templates";
import preferenceRoutes from "./routes/preferences";
import applicationsRoutes from "./routes/applications";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(
  pinoHttp({
    autoLogging: true
  })
);

app.use("/api/v1", healthRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/inbox", inboxRoutes);
app.use("/api/v1/templates", templateRoutes);
app.use("/api/v1/users", preferenceRoutes);
app.use("/api/v1/applications", applicationsRoutes);

app.use((_, res) => {
  res.status(404).json({ error: "Not found" });
});

export default app;
