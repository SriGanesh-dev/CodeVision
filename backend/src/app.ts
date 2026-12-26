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
import { requireAuth } from './auth/authMiddleware.js';
import {
  authenticateUser,
  createJws,
  registerUser,
  verifyJws,
} from './auth/authService.js';

const app = express();

app.use(express.json({ limit: MAX_REQUEST_BODY_BYTES }));

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    typeof email !== 'string' ||
    typeof password !== 'string'
  ) {
    res.status(400).json({ error: 'Name, email, and password are required.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  try {
    const user = registerUser(name, email, password);
    res.status(201).json({ token: createJws(user), user });
  } catch (error) {
    res.status(409).json({
      error: error instanceof Error ? error.message : 'Could not create account.',
    });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const user = authenticateUser(email, password);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  res.json({ token: createJws(user), user });
});

app.get('/api/auth/me', (req, res) => {
  const header = req.header('Authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const user = token ? verifyJws(token) : null;
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }
  res.json({ user });
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "visualize-ai-backend",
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

app.post('/api/trace', requireAuth, async (req, res) => {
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

app.post('/api/trace/:id/stop', requireAuth, async (req, res) => {
  const executionId = req.params.id;
  if (typeof executionId !== 'string' || !executionId) {
    res.status(400).json({ error: 'executionId is required.' });
    return;
  }
  const stopped =
    (await stopPythonRuntimeTrace(executionId)) ||
    (await stopCompiledRuntimeTrace(executionId));
  if (!stopped) {
    res.status(404).json({ error: 'Trace is not running.' });
    return;
  }
  res.status(202).json({ executionId, status: 'stopping' });
});

app.use('/api/execute', requireAuth, executionRoutes);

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
