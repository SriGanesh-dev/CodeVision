import express from 'express';
import {
  buildPythonRuntimeTrace,
  stopPythonRuntimeTrace,
} from './tracing/runtimeTraceService.js';
import {
  buildCompiledRuntimeTrace,
  stopCompiledRuntimeTrace,
} from './tracing/compiledRuntimeTraceService.js';
import executionRoutes from './routes/executionRoutes.js';
import authRoutes from './routes/authRoutes.js';
import {
  ExecutionQueueFullError,
  ExecutionQueueWaitExpiredError,
} from './execution/executionScheduler.js';
import {
  MAX_REQUEST_BODY_BYTES,
  MAX_SOURCE_CODE_LENGTH,
  MAX_STDIN_LENGTH,
} from './execution/executionLimits.js';
import { inspectDockerReadiness } from './execution/runners/pythonRunner.js';

const app = express();

app.use(express.json({ limit: MAX_REQUEST_BODY_BYTES }));
app.use('/api/auth', authRoutes);

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "codevision-backend",
  });
});

app.get('/api/health/ready', async (_req, res) => {
  const readiness = await inspectDockerReadiness();
  const ready =
    readiness.dockerAvailable &&
    readiness.images.python &&
    readiness.images.java &&
    readiness.images.c;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    ...readiness,
  });
});

app.post('/api/trace', async (req, res) => {
  try {
    if (typeof req.body?.code !== 'string') {
      res.status(400).json({ error: 'code must be a string' });
      return;
    }
    if (req.body.code.length > MAX_SOURCE_CODE_LENGTH) {
      res.status(413).json({ error: `code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer` });
      return;
    }
    if (
      req.body.input !== undefined &&
      (typeof req.body.input !== 'string' || req.body.input.length > MAX_STDIN_LENGTH)
    ) {
      res.status(400).json({ error: `input must be a string of at most ${MAX_STDIN_LENGTH} characters` });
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
        await buildPythonRuntimeTrace(req.body.code, req.body?.executionId, req.body.input ?? ''),
      );
      return;
    }

    res.json(
      await buildCompiledRuntimeTrace(
        req.body.code,
        language,
        req.body?.executionId,
        req.body.input ?? '',
      ),
    );
  } catch (error) {
    if (error instanceof ExecutionQueueFullError) {
      res.status(429).json({ error: error.message });
      return;
    }
    if (error instanceof ExecutionQueueWaitExpiredError) {
      res.status(503).json({ error: error.message });
      return;
    }
    const message = error instanceof Error ? error.message : 'Invalid trace request';
    const status =
      error instanceof RangeError ? 413 : error instanceof TypeError ? 400 : 500;
    res.status(status).json({ error: message });
  }
});

app.post('/api/trace/stream', async (req, res) => {
  if (typeof req.body?.code !== 'string') {
    res.status(400).json({ error: 'code must be a string' });
    return;
  }
  if (req.body.code.length > MAX_SOURCE_CODE_LENGTH) {
    res.status(413).json({ error: `code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer` });
    return;
  }
  if (
    req.body.input !== undefined &&
    (typeof req.body.input !== 'string' || req.body.input.length > MAX_STDIN_LENGTH)
  ) {
    res.status(400).json({ error: `input must be a string of at most ${MAX_STDIN_LENGTH} characters` });
    return;
  }

  const language =
    req.body?.language === 'java'
      ? 'java'
      : req.body?.language === 'c'
        ? 'c'
        : 'python';
  const executionId =
    typeof req.body?.executionId === 'string' ? req.body.executionId : undefined;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('started', { executionId, language });

  try {
    const trace =
      language === 'python'
        ? await buildPythonRuntimeTrace(req.body.code, executionId, req.body.input ?? '')
        : await buildCompiledRuntimeTrace(req.body.code, language, executionId, req.body.input ?? '');

    const events = trace.events ?? [];
    const chunkSize = 25;
    for (let i = 0; i < events.length; i += chunkSize) {
      sendEvent('events', { chunk: events.slice(i, i + chunkSize), total: events.length });
    }
    sendEvent('done', {
      status: trace.status,
      analysisMode: trace.analysisMode,
      output: trace.output,
      error: trace.error,
      totalEvents: events.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Streaming trace failed.';
    sendEvent('error', { message });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/trace/:id/stop', async (req, res) => {
  const stopped =
    (await stopPythonRuntimeTrace(req.params.id)) ||
    (await stopCompiledRuntimeTrace(req.params.id));
  if (!stopped) {
    res.status(404).json({ error: 'Trace is not running.' });
    return;
  }
  res.status(202).json({ executionId: req.params.id, status: 'stopping' });
});

app.use('/api/execute', executionRoutes);

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (typeof error === 'object' && error !== null && 'type' in error) {
    const parserError = error as { type?: string };
    if (parserError.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body exceeds the maximum allowed size.' });
      return;
    }
    if (parserError.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Request body must contain valid JSON.' });
      return;
    }
  }

  next(error);
});

export default app;
