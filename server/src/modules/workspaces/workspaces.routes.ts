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
        select: {
          id: true,
          name: true,
          ownerId: true,
          createdAt: true,
          updatedAt: true,
        },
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
        select: {
          id: true,
          name: true,
          ownerId: true,
          createdAt: true,
          updatedAt: true,
          members: {
            select: {
              workspaceId: true,
              userId: true,
              role: true,
              createdAt: true,
            },
          },
        },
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
        select: {
          id: true,
          name: true,
          ownerId: true,
          createdAt: true,
          updatedAt: true,
          members: {
            select: {
              workspaceId: true,
              userId: true,
              role: true,
              createdAt: true,
              user: { select: { id: true, name: true, email: true } },
            },
          },
        },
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
        await prisma.notification.create({
          data: {
            userId: user.id,
            type: "WORKSPACE_INVITATION",
            payload: { workspaceId, message: "You were invited to join a workspace." },
          },
        });
      }
      response.status(202).json({
        message: "If the account exists, a workspace invitation has been added.",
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

      router.post("/:id/invitations/notifications/:notificationId/accept", async (request: Request, response: Response, next) => {
        try {
          const workspaceId = getRouteParam(request.params.id, "id");
          const notificationId = getRouteParam(request.params.notificationId, "notificationId");
          const notification = await prisma.notification.findFirst({
            where: {
              id: notificationId,
              userId: request.authUser!.id,
              type: "WORKSPACE_INVITATION",
            },
          });
          if (!notification) throw httpError(404, "INVITATION_NOT_FOUND", "Invitation not found.");
          const payload = notification.payload as { workspaceId?: string };
          if (payload.workspaceId !== workspaceId) {
            throw httpError(404, "INVITATION_NOT_FOUND", "Invitation not found.");
          }
          await prisma.workspaceMember.upsert({
            where: { workspaceId_userId: { workspaceId, userId: request.authUser!.id } },
            create: { workspaceId, userId: request.authUser!.id, role: "MEMBER" },
            update: {},
          });
          await prisma.notification.update({
            where: { id: notification.id },
            data: { readAt: new Date(), payload: { workspaceId, message: "Workspace invitation accepted." } },
          });
          response.status(201).json({ workspaceId, role: "MEMBER" });
        } catch (error) {
          next(error);
        }
      });
      await prisma.projectMember.deleteMany({
        where: {
          userId,
          project: { workspaceId },
        },
      });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
