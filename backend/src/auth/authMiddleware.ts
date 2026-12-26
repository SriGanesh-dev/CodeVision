import type { NextFunction, Request, Response } from 'express';
import { verifyJws } from './authService.js';

export type AuthenticatedRequest = Request & {
  authUser?: {
    id: string;
    name: string;
    email: string;
  };
};

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header('Authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const user = verifyJws(header.slice(7).trim());
  if (!user) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  (req as AuthenticatedRequest).authUser = user;
  next();
}
