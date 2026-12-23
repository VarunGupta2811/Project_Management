import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";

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
    const authorization = request.header("authorization");
    if (authorization?.startsWith("Bearer ")) {
      try {
        const secret = process.env.JWT_SECRET;
        if (!secret) {
          response.status(503).json({ code: "JWT_DISABLED", message: "JWT authentication is not configured." });
          return;
        }
        const payload = jwt.verify(authorization.slice(7), secret, { issuer: "taskflow" });
        const subject = typeof payload === "object" && typeof payload.sub === "string" ? payload.sub : null;
        if (!subject) {
          response.status(401).json({ code: "JWT_INVALID", message: "The access token is invalid." });
          return;
        }
        const user = await prisma.user.findUnique({
          where: { id: subject },
          select: { id: true, email: true, name: true, emailVerified: true },
        });
        if (!user) {
          response.status(401).json({ code: "JWT_INVALID", message: "The access token is invalid." });
          return;
        }
        request.authUser = user;
        next();
        return;
      } catch {
        response.status(401).json({ code: "JWT_INVALID", message: "The access token is invalid." });
        return;
      }
    }

    if (!request.session.userId) {
      response.status(401).json({
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
        details: undefined,
      });
      return;
    }

    const [user, session] = await Promise.all([
      prisma.user.findUnique({
        where: { id: request.session.userId },
        select: { id: true, email: true, name: true, emailVerified: true },
      }),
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
