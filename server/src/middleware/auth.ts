import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { forbidden, unauthorized } from '../lib/errors';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  canApplyDiscount: boolean;
  maxDiscountPercent: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface TokenPayload {
  sub: string;
  role: Role;
  tv: number;
}

export function signToken(user: { id: string; role: Role; tokenVersion: number }) {
  return jwt.sign({ sub: user.id, role: user.role, tv: user.tokenVersion } satisfies TokenPayload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

/** Verifies the JWT and re-checks the user in the database (active + token version). */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  let payload: TokenPayload;
  try {
    payload = jwt.verify(header.slice(7), env.JWT_SECRET) as unknown as TokenPayload;
  } catch (err) {
    const expired = err instanceof jwt.TokenExpiredError;
    return next(unauthorized(expired ? 'Your session has expired. Please log in again.' : 'Invalid token'));
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || !user.isActive || user.tokenVersion !== payload.tv) {
    return next(unauthorized('Your session is no longer valid. Please log in again.'));
  }
  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    canApplyDiscount: user.canApplyDiscount,
    maxDiscountPercent: user.maxDiscountPercent.toString(),
  };
  next();
}

export const authorize =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

export const adminOnly = authorize('ADMIN');
export const isAdmin = (req: Request) => req.user?.role === 'ADMIN';
