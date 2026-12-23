import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { getRouteParam } from "../../utils/http.js";
import {
  workspaceCreateSchema,
  workspaceInvitationSchema,
  workspaceMemberSchema,
} from "./workspaces.schemas.js";

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
}

async function requireWorkspaceAdmin(prisma: PrismaClient, userId: string, workspaceId: string) {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) throw httpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");

  if (workspace.ownerId === userId) return workspace;
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (member?.role !== "ADMIN") {
    throw httpError(403, "FORBIDDEN", "Workspace admin access is required.");
  }
  return workspace;
}

export function workspaceRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/", async (request: Request, response: Response, next) => {
    try {
      const workspaces = await prisma.workspace.findMany({
        where: {
          OR: [
            { ownerId: request.authUser!.id },
            { members: { some: { userId: request.authUser!.id } } },
          ],
        },
        orderBy: { createdAt: "desc" },
        include: { members: true },
      });
      response.json({ data: workspaces, page: 1, limit: workspaces.length });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", async (request: Request, response: Response, next) => {
    try {
      const input = workspaceCreateSchema.parse(request.body);
      const workspace = await prisma.workspace.create({
        data: {
          name: input.name,
          ownerId: request.authUser!.id,
          members: {
            create: { userId: request.authUser!.id, role: "ADMIN" },
          },
        },
        include: { members: true },
      });
      response.status(201).json(workspace);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.id, "id");
      const workspace = await prisma.workspace.findFirst({
        where: {
          id: workspaceId,
          OR: [
            { ownerId: request.authUser!.id },
            { members: { some: { userId: request.authUser!.id } } },
          ],
        },
        include: { members: { include: { user: true } } },
      });
      if (!workspace) throw httpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
      response.json(workspace);
    } catch (error) {
      next(error);
    }
  });

  router.post("/:id/invitations", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.id, "id");
      await requireWorkspaceAdmin(prisma, request.authUser!.id, workspaceId);
      const input = workspaceInvitationSchema.parse(request.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      if (user) {
        await prisma.workspaceMember.upsert({
          where: {
            workspaceId_userId: { workspaceId, userId: user.id },
          },
          create: { workspaceId, userId: user.id, role: "MEMBER" },
          update: {},
        });
      }
      response.status(202).json({
        message: "Invitation accepted for an existing user or queued for registration.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/:id/members/:userId", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.id, "id");
      const userId = getRouteParam(request.params.userId, "userId");
      await requireWorkspaceAdmin(prisma, request.authUser!.id, workspaceId);
      const input = workspaceMemberSchema.parse(request.body);
      const member = await prisma.workspaceMember.update({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId,
          },
        },
        data: { role: input.role },
      });
      response.json(member);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:id/members/:userId", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.id, "id");
      const userId = getRouteParam(request.params.userId, "userId");
      await requireWorkspaceAdmin(prisma, request.authUser!.id, workspaceId);
      await prisma.workspaceMember.delete({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId,
          },
        },
      });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
