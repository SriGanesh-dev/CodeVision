import { Router } from 'express';
import { AuthError, authService, type DsaItemStatus } from '../auth/authService.js';
import { requireAuth, type AuthenticatedRequest } from '../auth/authMiddleware.js';

const router = Router();

router.post('/register', async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await authService.register(name, email, password);
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Registration failed.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await authService.login(email, password);
    res.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Login failed.' });
  }
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user, storage: authService.storageBackend });
});

router.put('/progress', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawProgress = req.body?.progress;
    if (!rawProgress || typeof rawProgress !== 'object' || Array.isArray(rawProgress)) {
      res.status(400).json({ error: 'progress must be an object map.' });
      return;
    }
    const updatedUser = await authService.updateProgress(
      req.user.id,
      rawProgress as Record<string, DsaItemStatus>,
    );
    res.json({ user: updatedUser });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to update progress.' });
  }
});

router.post('/logout', (_req, res) => {
  res.json({ ok: true });
});

export default router;
