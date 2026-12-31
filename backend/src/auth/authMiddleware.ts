import type { NextFunction, Request, Response } from 'express';
import { authService, verifyAuthToken, type PublicUser } from './authService.js';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    const user = await authService.getUserById(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(500).json({ error: 'Authentication check failed.' });
  }
}
