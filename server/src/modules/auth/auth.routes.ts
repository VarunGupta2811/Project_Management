import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { DoubleCsrfProtection } from "csrf-csrf";
import { requireSession } from "../../middleware/requireSession.js";
import type { RedisClientType } from "redis";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyRegisterSchema,
} from "./auth.schemas.js";
import { generateOtp, hashOtp, hashPassword, verifyPassword } from "./auth.utils.js";
import { sendOtpEmail } from "./mailer.js";

const OTP_TTL_SECONDS = 10 * 60;

export function authRouter(
  prisma: PrismaClient,
  redis: RedisClientType,
  csrfProtection: DoubleCsrfProtection,
) {
  const router = Router();

  router.post("/register", async (request: Request, response: Response, next) => {
    try {
      const input = registerSchema.parse(request.body);
      const existing = await prisma.user.findUnique({ where: { email: input.email } });
      if (existing) {
        response.status(202).json({ message: "If the account can be registered, a verification code has been sent." });
        return;
      }

      const otp = generateOtp();
      await redis.set(
        `pending-register:${input.email}`,
        JSON.stringify({
          name: input.name,
          email: input.email,
          passwordHash: await hashPassword(input.password),
          otpHash: hashOtp(otp),
          attempts: 0,
        }),
        { EX: OTP_TTL_SECONDS },
      );
      await sendOtpEmail(input.email, otp, "registration");

      response.status(202).json({
        message: "Verification code sent.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/register/verify", async (request: Request, response: Response, next) => {
    try {
      const input = verifyRegisterSchema.parse(request.body);
      const raw = await redis.get(`pending-register:${input.email}`);
      if (!raw) {
        response.status(410).json({
          code: "OTP_EXPIRED",
          message: "The verification code is expired or invalid.",
          details: undefined,
        });
        return;
      }

      const pending = JSON.parse(raw) as {
        name: string;
        email: string;
        passwordHash: string;
        otpHash: string;
        attempts: number;
      };
      if (pending.attempts >= 5) {
        await redis.del(`pending-register:${input.email}`);
        response.status(423).json({
          code: "OTP_ATTEMPTS_EXCEEDED",
          message: "Too many invalid verification attempts.",
          details: undefined,
        });
        return;
      }

      if (pending.otpHash !== hashOtp(input.otp)) {
        pending.attempts += 1;
        await redis.set(
          `pending-register:${input.email}`,
          JSON.stringify(pending),
          { KEEPTTL: true },
        );
        response.status(400).json({
          code: "OTP_INVALID",
          message: "The verification code is incorrect.",
          details: undefined,
        });
        return;
      }

      const user = await prisma.user.create({
        data: {
          name: pending.name,
          email: pending.email,
          passwordHash: pending.passwordHash,
          emailVerified: true,
        },
      });
      await redis.del(`pending-register:${input.email}`);

      response.status(201).json({
        id: user.id,
        name: user.name,
        email: user.email,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/login", async (request: Request, response: Response, next) => {
    try {
      const input = loginSchema.parse(request.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });

      if (!user) {
        response.status(401).json({
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect.",
          details: undefined,
        });
        return;
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        response.status(401).json({
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect.",
          details: undefined,
        });
        return;
      }

      if (!(await verifyPassword(input.password, user.passwordHash))) {
        const failedLogins = user.failedLogins + 1;
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLogins,
            ...(failedLogins >= 5 ? { lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : {}),
          },
        });
        await prisma.securityLog.create({
          data: {
            userId: user.id,
            event: "LOGIN_FAILED",
            ip: request.ip ?? null,
            userAgent: request.get("user-agent") ?? null,
          },
        });
        response.status(401).json({
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect.",
          details: undefined,
        });
        return;
      }

      if (!user.emailVerified) {
        response.status(403).json({
          code: "EMAIL_NOT_VERIFIED",
          message: "Verify your email before logging in.",
          details: undefined,
        });
        return;
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: null },
      });

      if (user.totpEnabled) {
        request.session.regenerate((regenerateError) => {
          if (regenerateError) {
            next(regenerateError);
            return;
          }
          request.session.mfaUserId = user.id;
          response.status(403).json({
            code: "MFA_REQUIRED",
            message: "TOTP verification is required.",
            csrfToken: request.app.locals.generateCsrfToken(request, response),
            details: undefined,
          });
        });
        return;
      }

      request.session.regenerate((regenerateError) => {
        if (regenerateError) {
          next(regenerateError);
          return;
        }
        request.session.userId = user.id;

        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        void prisma.session.create({
          data: {
            id: request.sessionID,
            userId: user.id,
            csrfToken: "",
            expiresAt,
            userAgent: request.get("user-agent") ?? null,
            ip: request.ip ?? null,
          },
        }).then(() => {
          response.status(200).json({
            message: "Login successful.",
            csrfToken: request.app.locals.generateCsrfToken(request, response),
          });
        }).catch(next);
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      if (request.session.userId) {
        await prisma.refreshToken.updateMany({
          where: { userId: request.session.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await prisma.session.updateMany({
          where: { id: request.sessionID },
          data: { isActive: false },
        });
      }
      request.session.destroy((error) => {
        if (error) {
          next(error);
          return;
        }
        response.clearCookie("taskflow.sid");
        response.clearCookie("taskflow.csrf");
        response.clearCookie("taskflow.refresh");
        response.status(204).send();
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout-all", csrfProtection, requireSession(prisma), async (request: Request, response: Response, next) => {
    try {
      const userId = request.session.userId;
      if (userId) {
        await prisma.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await prisma.session.updateMany({
          where: { userId, isActive: true },
          data: { isActive: false },
        });
      }
      request.session.destroy((error) => {
        if (error) {
          next(error);
          return;
        }
        response.clearCookie("taskflow.sid");
        response.clearCookie("taskflow.csrf");
        response.clearCookie("taskflow.refresh");
        response.status(204).send();
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/forgot-password", async (request: Request, response: Response, next) => {
    try {
      const input = forgotPasswordSchema.parse(request.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      if (user) {
        const otp = generateOtp();
        await prisma.otpCode.create({
          data: {
            userId: user.id,
            purpose: "PASSWORD_RESET",
            codeHash: hashOtp(otp),
            expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
          },
        });
        await sendOtpEmail(input.email, otp, "password reset");
      }
      response.status(202).json({
        message: "If the account exists, a reset code has been sent.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/reset-password", async (request: Request, response: Response, next) => {
    try {
      const input = resetPasswordSchema.parse(request.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      if (!user) {
        response.status(400).json({
          code: "RESET_INVALID",
          message: "The reset code is invalid or expired.",
          details: undefined,
        });
        return;
      }

      const otp = await prisma.otpCode.findFirst({
        where: {
          userId: user.id,
          purpose: "PASSWORD_RESET",
          usedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: 5 },
        },
        orderBy: { createdAt: "desc" },
      });
      if (!otp || otp.codeHash !== hashOtp(input.otp)) {
        if (otp) {
          await prisma.otpCode.update({
            where: { id: otp.id },
            data: { attempts: { increment: 1 } },
          });
        }
        response.status(400).json({
          code: "RESET_INVALID",
          message: "The reset code is invalid or expired.",
          details: undefined,
        });
        return;
      }

      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: {
            passwordHash: await hashPassword(input.password),
            failedLogins: 0,
            lockedUntil: null,
          },
        }),
        prisma.otpCode.update({
          where: { id: otp.id },
          data: { usedAt: new Date() },
        }),
        prisma.session.updateMany({
          where: { userId: user.id, isActive: true },
          data: { isActive: false },
        }),
        prisma.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);

      response.status(200).json({
        message: "Password reset successful.",
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
