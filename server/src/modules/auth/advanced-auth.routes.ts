import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import { randomBytes, createHash } from "node:crypto";
import type { DoubleCsrfProtection } from "csrf-csrf";
import { requireSession } from "../../middleware/requireSession.js";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function authSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET must be configured.");
  return secret;
}

export function advancedAuthRouter(prisma: PrismaClient, csrfProtection: DoubleCsrfProtection) {
  const router = Router();

  router.post("/token", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      const user = request.authUser!;
      const accessToken = jwt.sign(
        { sub: user.id, email: user.email },
        authSecret(),
        { expiresIn: "15m", issuer: "taskflow" },
      );
      const refreshToken = randomBytes(48).toString("hex");
      await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(refreshToken),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      response.cookie("taskflow.refresh", refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      response.json({ accessToken, expiresIn: 900 });
    } catch (error) {
      next(error);
    }
  });

  router.post("/refresh", csrfProtection, async (request: Request, response: Response, next) => {
    try {
      const refreshToken =
        typeof request.cookies?.["taskflow.refresh"] === "string"
          ? request.cookies["taskflow.refresh"]
          : undefined;
      if (!refreshToken) {
        response.status(401).json({ code: "REFRESH_REQUIRED", message: "Refresh token is required." });
        return;
      }
      const existing = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(refreshToken) },
        include: { user: true },
      });
      if (
        !existing ||
        existing.revokedAt ||
        existing.expiresAt <= new Date()
      ) {
        response.status(401).json({ code: "REFRESH_INVALID", message: "Refresh token is invalid." });
        return;
      }

      await prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      const replacement = randomBytes(48).toString("hex");
      await prisma.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: hashToken(replacement),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      const accessToken = jwt.sign(
        { sub: existing.userId, email: existing.user.email },
        authSecret(),
        { expiresIn: "15m", issuer: "taskflow" },
      );
      response.cookie("taskflow.refresh", replacement, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      response.json({ accessToken, expiresIn: 900 });
    } catch (error) {
      next(error);
    }
  });

  router.post("/2fa/enable", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      if (request.authUser!.emailVerified === false) {
        response.status(403).json({ code: "EMAIL_NOT_VERIFIED", message: "Verify email before enabling 2FA." });
        return;
      }
      const existing = await prisma.user.findUnique({ where: { id: request.authUser!.id } });
      if (existing?.totpEnabled) {
        response.status(409).json({ code: "TOTP_ALREADY_ENABLED", message: "TOTP is already enabled." });
        return;
      }
      const secret = generateSecret();
      await prisma.user.update({
        where: { id: request.authUser!.id },
        data: { twoFactorSecret: secret },
      });
      const otpauth = generateURI({
        issuer: "TaskFlow",
        label: request.authUser!.email,
        secret,
      });
      const qrCode = await QRCode.toDataURL(otpauth);
      response.json({ secret, qrCode });
    } catch (error) {
      next(error);
    }
  });

  router.post("/2fa/verify", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      const code = typeof request.body.code === "string" ? request.body.code : "";
      const user = await prisma.user.findUnique({ where: { id: request.authUser!.id } });
      const result = user?.twoFactorSecret
        ? verifySync({ secret: user.twoFactorSecret, token: code })
        : null;
      if (!result?.valid) {
        response.status(400).json({ code: "TOTP_INVALID", message: "The TOTP code is invalid." });
        return;
      }
      await prisma.user.update({
        where: { id: request.authUser!.id },
        data: { totpEnabled: true },
      });
      response.json({ verified: true });
    } catch (error) {
      next(error);
    }
  });

  router.post("/2fa/disable", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      const code = typeof request.body.code === "string" ? request.body.code : "";
      const user = await prisma.user.findUnique({ where: { id: request.authUser!.id } });
      const result = user?.twoFactorSecret
        ? verifySync({ secret: user.twoFactorSecret, token: code })
        : null;
      if (!user?.totpEnabled || !result?.valid) {
        response.status(400).json({ code: "TOTP_INVALID", message: "A valid TOTP code is required." });
        return;
      }
      await prisma.user.update({
        where: { id: request.authUser!.id },
        data: { twoFactorSecret: null, totpEnabled: false },
      });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.post("/2fa/login/verify", csrfProtection, async (request: Request, response: Response, next) => {
    try {
      const pendingUserId = request.session.mfaUserId;
      if (!pendingUserId) {
        response.status(401).json({ code: "MFA_NOT_PENDING", message: "No TOTP challenge is pending." });
        return;
      }
      const code = typeof request.body.code === "string" ? request.body.code : "";
      const user = await prisma.user.findUnique({ where: { id: pendingUserId } });
      const result = user?.twoFactorSecret
        ? verifySync({ secret: user.twoFactorSecret, token: code })
        : null;
      if (!user?.totpEnabled || !result?.valid) {
        response.status(400).json({ code: "TOTP_INVALID", message: "The TOTP code is invalid." });
        return;
      }
      request.session.regenerate((error) => {
        if (error) {
          next(error);
          return;
        }
        request.session.userId = user.id;
        void prisma.session.create({
          data: {
            id: request.sessionID,
            userId: user.id,
            csrfToken: "",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            userAgent: request.get("user-agent") ?? null,
            ip: request.ip ?? null,
          },
        }).then(() => {
          response.json({
            verified: true,
            csrfToken: request.app.locals.generateCsrfToken(request, response),
          });
        }).catch(next);
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
