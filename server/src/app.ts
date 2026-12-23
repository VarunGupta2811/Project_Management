import cors from "cors";
import express from "express";
import helmet from "helmet";
import session from "express-session";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { RedisStore } from "connect-redis";
import { doubleCsrf } from "csrf-csrf";
import { createClient, type RedisClientType } from "redis";
import { rateLimit } from "express-rate-limit";
import { PrismaClient } from "@prisma/client";
import type { Server as SocketServer } from "socket.io";
import { authRouter } from "./modules/auth/auth.routes.js";
import { workspaceRouter } from "./modules/workspaces/workspaces.routes.js";
import { projectRouter } from "./modules/projects/projects.routes.js";
import { taskRouter } from "./modules/tasks/tasks.routes.js";
import { commentRouter } from "./modules/comments/comments.routes.js";
import { notificationRouter } from "./modules/notifications/notifications.routes.js";
import { attachmentRouter } from "./modules/attachments/attachments.routes.js";
import { reportRouter } from "./modules/reports/reports.routes.js";
import { searchRouter } from "./modules/search/search.routes.js";
import { advancedAuthRouter } from "./modules/auth/advanced-auth.routes.js";
import { oauthRouter } from "./modules/auth/oauth.routes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { requireSession } from "./middleware/requireSession.js";

export interface AppOptions {
  redis?: RedisClientType;
  prisma?: PrismaClient;
  io?: SocketServer;
}

declare module "express-session" {
  interface SessionData {
    userId?: string;
    csrfToken?: string;
    mfaUserId?: string;
    oauthState?: string;
  }
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  if (process.env.NODE_ENV === "production") {
    if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required in production.");
    if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required in production.");
    if (!process.env.OTP_HMAC_SECRET && !process.env.SESSION_SECRET) {
      throw new Error("OTP_HMAC_SECRET or SESSION_SECRET is required in production.");
    }
  }
  const redis =
    options.redis ??
    createClient({ url: process.env.REDIS_URL ?? "redis://localhost:6379" });
  if (!options.redis) {
    redis.on("error", (error) => console.error("Redis connection error", error));
    void redis.connect();
  }
  const prisma = options.prisma ?? new PrismaClient();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup({
    openapi: "3.1.0",
    info: {
      title: "TaskFlow API",
      version: "0.1.0",
      description: "Workspace, project, task, authentication, and reporting API.",
    },
    servers: [{ url: "/api/v1" }],
    paths: {
      "/health": { get: { summary: "Health check", responses: { "200": { description: "Healthy" } } } },
      "/auth/register": { post: { summary: "Start registration", responses: { "202": { description: "OTP sent" } } } },
      "/auth/login": { post: { summary: "Create a session", responses: { "200": { description: "Login successful" } } } },
      "/workspaces": { get: { summary: "List workspaces", responses: { "200": { description: "Workspace list" } } } },
      "/projects/{id}": { get: { summary: "Get project", responses: { "200": { description: "Project" } } } },
      "/projects/{id}/metrics": { get: { summary: "Get project metrics", responses: { "200": { description: "Metrics" } } } },
      "/tasks/{id}": { get: { summary: "Get task", responses: { "200": { description: "Task details" } } } },
    },
  }));

  const sessionMiddleware = session({
    name: "taskflow.sid",
    secret: process.env.SESSION_SECRET ?? "development-only-change-before-production",
    resave: false,
    saveUninitialized: false,
    store: new RedisStore({ client: redis }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 24 * 60 * 60 * 1000,
    },
  });
  app.use(sessionMiddleware);

  const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
    getSecret: () => process.env.SESSION_SECRET ?? "development-only-change-before-production",
    cookieName: "taskflow.csrf",
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    size: 64,
    getSessionIdentifier: (request) => request.session.id,
    getCsrfTokenFromRequest: (request) =>
      typeof request.headers["x-csrf-token"] === "string"
        ? request.headers["x-csrf-token"]
        : undefined,
  });

  app.locals.generateCsrfToken = generateCsrfToken;
  app.locals.redis = redis;
  app.locals.prisma = prisma;
  app.locals.sessionMiddleware = sessionMiddleware;
  app.locals.io = options.io;

  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (request) =>
      request.path.startsWith("/google") ||
      request.path.startsWith("/github"),
  });

  app.get("/api/v1/health", (_request, response) => {
    response.status(200).json({
      status: "ok",
      service: "taskflow-api",
    });
  });

  app.get("/api/v1/auth/providers", (_request, response) => {
    response.json({
      google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    });
  });

  app.use("/api/v1/auth", authRateLimit, authRouter(prisma, redis, doubleCsrfProtection));
  app.use("/api/v1/auth", authRateLimit, advancedAuthRouter(prisma, doubleCsrfProtection));
  app.use("/api/v1/auth", authRateLimit, oauthRouter(prisma));
  app.use("/api/v1", doubleCsrfProtection);
  app.use("/api/v1/workspaces", requireSession(prisma), workspaceRouter(prisma));
  app.use("/api/v1/projects", requireSession(prisma), projectRouter(prisma));
  app.use("/api/v1", requireSession(prisma), taskRouter(prisma, options.io));
  app.use("/api/v1", requireSession(prisma), commentRouter(prisma, options.io));
  app.use("/api/v1", requireSession(prisma), notificationRouter(prisma, options.io));
  app.use("/api/v1", requireSession(prisma), attachmentRouter(prisma, options.io));
  app.use("/api/v1/projects", requireSession(prisma), reportRouter(prisma));
  app.use("/api/v1", requireSession(prisma), searchRouter(prisma));

  app.get("/api/v1/auth/me", requireSession(prisma), (request, response) => {
    response.json({
      user: request.authUser,
      csrfToken: generateCsrfToken(request, response),
    });
  });

  app.use(errorHandler);

  return app;
}
