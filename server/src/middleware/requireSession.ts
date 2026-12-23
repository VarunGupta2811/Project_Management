import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export function requireSession(prisma: PrismaClient) {
  return async (request: Request, response: Response, next: NextFunction) => {
    if (!request.session.userId) {
      response.status(401).json({
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
        details: undefined,
      });
      return;
    }

    const [user, session] = await Promise.all([
      prisma.user.findUnique({ where: { id: request.session.userId } }),
      prisma.session.findUnique({ where: { id: request.sessionID } }),
    ]);

    if (!user || !session?.isActive || session.expiresAt <= new Date()) {
      response.status(401).json({
        code: "SESSION_INVALID",
        message: "The session is no longer active.",
        details: undefined,
      });
      return;
    }

    request.authUser = user;
    next();
  };
}
