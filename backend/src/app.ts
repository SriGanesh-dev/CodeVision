
import express from "express";
import executionRoutes from "./routes/executionRoutes.js";

const app = express();

app.use(express.json({ limit: "256kb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "visualize-ai-backend",
  });
});

app.use("/api/execute", executionRoutes);

export default app;
