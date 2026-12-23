import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { Strategy as GitHubStrategy } from "passport-github2";
import { randomBytes } from "node:crypto";

type OAuthProfile = {
  id: string;
  displayName?: string;
  emails?: Array<{ value: string }>;
  _json?: { email_verified?: boolean };
};

export function oauthRouter(prisma: PrismaClient) {
  const router = Router();
  router.use(passport.initialize());

  async function findOrCreateOAuthUser(profile: OAuthProfile) {
    const email = profile.emails?.[0]?.value?.trim().toLowerCase();
    if (!email) throw new Error("OAuth provider did not return an email.");
    if (profile._json?.email_verified === false) {
      throw new Error("OAuth provider email is not verified.");
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new Error("OAuth account linking requires explicit confirmation.");
    }
    return prisma.user.create({
      data: {
        email,
        name: profile.displayName?.trim() || email.split("@")[0]!,
        passwordHash: randomBytes(48).toString("hex"),
        emailVerified: true,
      },
    });
  }

  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(
      "google",
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: process.env.GOOGLE_CALLBACK_URL ?? "http://localhost:4000/api/v1/auth/google/callback",
        },
        async (_accessToken, _refreshToken, profile, done) => {
          try {
            done(null, await findOrCreateOAuthUser(profile));
          } catch (error) {
            done(error as Error);
          }
        },
      ),
    );
  }

  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    passport.use(
      "github",
      new GitHubStrategy(
        {
          clientID: process.env.GITHUB_CLIENT_ID,
          clientSecret: process.env.GITHUB_CLIENT_SECRET,
          callbackURL: process.env.GITHUB_CALLBACK_URL ?? "http://localhost:4000/api/v1/auth/github/callback",
        },
        async (_accessToken: string, _refreshToken: string, profile: OAuthProfile, done: (error: Error | null, user?: unknown) => void) => {
          try {
            done(null, await findOrCreateOAuthUser(profile));
          } catch (error) {
            done(error as Error);
          }
        },
      ),
    );
  }

  router.get("/google", (request: Request, response: Response) => {
    if (!process.env.GOOGLE_CLIENT_ID) {
      response.status(503).json({ code: "OAUTH_DISABLED", message: "Google OAuth is not configured." });
      return;
    }
    const state = randomBytes(24).toString("hex");
    request.session.oauthState = state;
    passport.authenticate("google", { scope: ["openid", "email", "profile"], state, session: false })(
      request,
      response,
    );
  });

  router.get("/google/callback", (request: Request, response: Response, next) => {
    const returnedState = typeof request.query.state === "string" ? request.query.state : "";
    if (!request.session.oauthState || returnedState !== request.session.oauthState) {
      response.redirect(`${process.env.CLIENT_ORIGIN ?? "http://localhost:5173"}/login?oauth=invalid_state`);
      return;
    }
    delete request.session.oauthState;
    passport.authenticate("google", { session: false }, (error, user) => {
      if (error || !user) {
        response.redirect("/login");
        return;
      }
      const oauthUser = user as { id: string; totpEnabled?: boolean };
      if (oauthUser.totpEnabled) {
        request.session.mfaUserId = oauthUser.id;
        response.redirect("/login?mfa=true");
        return;
      }
      request.session.regenerate((sessionError) => {
        if (sessionError) {
          next(sessionError);
          return;
        }
        request.session.userId = (user as { id: string }).id;
        void prisma.session.create({
          data: {
            id: request.sessionID,
            userId: (user as { id: string }).id,
            csrfToken: "",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            userAgent: request.get("user-agent") ?? null,
            ip: request.ip ?? null,
          },
        }).then(() => {
          response.redirect(`${process.env.CLIENT_ORIGIN ?? "http://localhost:5173"}/dashboard`);
        }).catch(next);
      });
    })(request, response, next);
  });

  router.get("/github", (request: Request, response: Response) => {
    if (!process.env.GITHUB_CLIENT_ID) {
      response.status(503).json({ code: "OAUTH_DISABLED", message: "GitHub OAuth is not configured." });
      return;
    }
    const state = randomBytes(24).toString("hex");
    request.session.oauthState = state;
    passport.authenticate("github", { scope: ["user:email"], state, session: false })(request, response);
  });

  router.get("/github/callback", (request: Request, response: Response, next) => {
    const returnedState = typeof request.query.state === "string" ? request.query.state : "";
    if (!request.session.oauthState || returnedState !== request.session.oauthState) {
      response.redirect(`${process.env.CLIENT_ORIGIN ?? "http://localhost:5173"}/login?oauth=invalid_state`);
      return;
    }
    delete request.session.oauthState;
    passport.authenticate("github", { session: false }, (error: Error | null, user: unknown) => {
      if (error || !user) {
        response.redirect("/login");
        return;
      }
      const oauthUser = user as { id: string; totpEnabled?: boolean };
      if (oauthUser.totpEnabled) {
        request.session.mfaUserId = oauthUser.id;
        response.redirect("/login?mfa=true");
        return;
      }
      request.session.regenerate((sessionError) => {
        if (sessionError) {
          next(sessionError);
          return;
        }
        request.session.userId = (user as { id: string }).id;
        void prisma.session.create({
          data: {
            id: request.sessionID,
            userId: (user as { id: string }).id,
            csrfToken: "",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            userAgent: request.get("user-agent") ?? null,
            ip: request.ip ?? null,
          },
        }).then(() => {
          response.redirect(`${process.env.CLIENT_ORIGIN ?? "http://localhost:5173"}/dashboard`);
        }).catch(next);
      });
    })(request, response, next);
  });

  return router;
}
