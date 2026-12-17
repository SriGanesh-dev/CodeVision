import express from 'express';
import { analyzeCode } from './codeAnalyzer.js';
import executionRoutes from "./routes/executionRoutes.js";

const app = express();

app.use(express.json({ limit: '100kb' }));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "visualize-ai-backend",
  });
});

app.use("/api/execute", executionRoutes);

app.post('/api/trace', (req, res) => {
  try {
    if (typeof req.body?.code !== 'string') {
      res.status(400).json({ error: 'code must be a string' });
      return;
    }
    if (req.body?.language && req.body.language !== 'python') {
      res.status(400).json({ error: 'Only Python tracing is currently supported' });
      return;
    }

    res.json({
      language: 'python',
      analysisMode: 'static',
      events: analyzeCode(req.body.code, 'python'),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid trace request';
    const status = error instanceof RangeError ? 413 : 400;
    res.status(status).json({ error: message });
  }
});

export default app;
