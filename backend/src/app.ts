import express from 'express';
import { buildStaticTrace } from './tracing/traceService.js';
import { buildPythonRuntimeTrace } from './tracing/runtimeTraceService.js';
import executionRoutes from './routes/executionRoutes.js';
import { analyzeCode } from './codeAnalyzer.js';
import executionRoutes from "./routes/executionRoutes.js";

const app = express();

app.use(express.json({ limit: '256kb' }));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "visualize-ai-backend",
  });
});

app.post('/api/trace', async (req, res) => {
  try {
    if (typeof req.body?.code !== 'string') {
      res.status(400).json({ error: 'code must be a string' });
      return;
    }

    if (
      req.body?.executionId !== undefined &&
      typeof req.body.executionId !== 'string'
    ) {
      res.status(400).json({ error: 'executionId must be a string' });
      return;
    }

    if (
      req.body?.language &&
      req.body.language !== 'python' &&
      req.body.language !== 'java' &&
      req.body.language !== 'c'
    ) {
      res.status(400).json({ error: 'Only Python, Java, and C tracing are currently supported' });
      return;
    }

    const language =
      req.body?.language === 'java'
        ? 'java'
        : req.body?.language === 'c'
          ? 'c'
          : 'python';
    if (language === 'python') {
      res.json(
        await buildPythonRuntimeTrace(req.body.code, req.body?.executionId),
      );
      return;
    }

    const trace = buildStaticTrace(req.body.code, language, req.body?.executionId);
    res.status(trace.status === 'error' ? 400 : 200).json(trace);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid trace request';
    const status =
      error instanceof RangeError ? 413 : error instanceof TypeError ? 400 : 500;
    res.status(status).json({ error: message });
  }
});

app.use('/api/execute', executionRoutes);

export default app;
