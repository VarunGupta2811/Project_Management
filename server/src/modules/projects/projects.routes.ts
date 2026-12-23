import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { getRouteParam } from "../../utils/http.js";
import { projectCreateSchema, projectUpdateSchema } from "./projects.schemas.js";

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
}

async function requireWorkspaceMember(prisma: PrismaClient, userId: string, workspaceId: string) {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) throw httpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  if (workspace.ownerId === userId) return workspace;
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!member) throw httpError(403, "FORBIDDEN", "Workspace membership is required.");
  return workspace;
}

async function requireWorkspaceAdmin(prisma: PrismaClient, userId: string, workspaceId: string) {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) throw httpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  if (workspace.ownerId === userId) return workspace;
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!member || member.role !== "ADMIN") {
    throw httpError(403, "FORBIDDEN", "Workspace admin access is required.");
  }
  return workspace;
}

async function requireProjectRole(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
  roles: Array<"MANAGER" | "MEMBER" | "VIEWER">,
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { workspace: true },
  });
  if (!project || project.deletedAt) {
    throw httpError(404, "PROJECT_NOT_FOUND", "Project not found.");
  }
  if (project.workspace.ownerId === userId) return project;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  if (!member || !roles.includes(member.role)) {
    throw httpError(403, "FORBIDDEN", "Project access is insufficient.");
  }
  return project;
}

export function projectRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/workspaces/:workspaceId/projects", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.workspaceId, "workspaceId");
      await requireWorkspaceMember(prisma, request.authUser!.id, workspaceId);
      const pageParam = typeof request.query.page === "string" ? Number(request.query.page) : 1;
      const limitParam = typeof request.query.limit === "string" ? Number(request.query.limit) : 20;
      if (!Number.isInteger(pageParam) || pageParam < 1 || !Number.isInteger(limitParam) || limitParam < 1 || limitParam > 100) {
        throw httpError(422, "INVALID_PAGINATION", "Page and limit must be positive integers.");
      }
      const page = pageParam;
      const limit = limitParam;
      const [data, total] = await Promise.all([
        prisma.project.findMany({
          where: { workspaceId, deletedAt: null },
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
        prisma.project.count({
          where: { workspaceId, deletedAt: null },
        }),
      ]);
      response.json({ data, page, limit, total });
    } catch (error) {
      next(error);
    }
  });

  router.post("/workspaces/:workspaceId/projects", async (request: Request, response: Response, next) => {
    try {
      const workspaceId = getRouteParam(request.params.workspaceId, "workspaceId");
      await requireWorkspaceAdmin(prisma, request.authUser!.id, workspaceId);
      const input = projectCreateSchema.parse(request.body);
      const project = await prisma.project.create({
        data: {
          workspaceId,
          name: input.name,
          ...(input.description !== undefined ? { description: input.description } : {}),
          members: {
            create: { userId: request.authUser!.id, role: "MANAGER" },
          },
        },
      });
      response.status(201).json(project);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      await requireProjectRole(prisma, request.authUser!.id, projectId, ["MANAGER", "MEMBER", "VIEWER"]);
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        include: {
          members: {
            include: {
              user: {
                select: { id: true, name: true, email: true },
              },
            },
          },
        },
      });
      response.json(project);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id/metrics", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      await requireProjectRole(prisma, request.authUser!.id, projectId, ["MANAGER", "MEMBER", "VIEWER"]);
      const [total, todo, inProgress, inReview, done, overdue] = await Promise.all([
        prisma.task.count({ where: { projectId, deletedAt: null } }),
        prisma.task.count({ where: { projectId, deletedAt: null, status: "TODO" } }),
        prisma.task.count({ where: { projectId, deletedAt: null, status: "IN_PROGRESS" } }),
        prisma.task.count({ where: { projectId, deletedAt: null, status: "IN_REVIEW" } }),
        prisma.task.count({ where: { projectId, deletedAt: null, status: "DONE" } }),
        prisma.task.count({
          where: {
            projectId,
            deletedAt: null,
            status: { not: "DONE" },
            dueDate: { lt: new Date() },
          },
        }),
      ]);
      response.json({
        total,
        todo,
        inProgress,
        inReview,
        done,
        overdue,
        completionPercent: total === 0 ? 0 : Math.round((done / total) * 100),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/:id", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      await requireProjectRole(prisma, request.authUser!.id, projectId, ["MANAGER"]);
      const input = projectUpdateSchema.parse(request.body);
      const project = await prisma.project.update({
        where: { id: projectId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      response.json(project);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:id", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      await requireProjectRole(prisma, request.authUser!.id, projectId, ["MANAGER"]);
      await prisma.project.update({
        where: { id: projectId },
        data: { deletedAt: new Date() },
      });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.post("/:id/join-requests", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) throw httpError(404, "PROJECT_NOT_FOUND", "Project not found.");
      await requireWorkspaceMember(
        prisma,
        request.authUser!.id,
        project.workspaceId,
      );
      const joinRequest = await prisma.projectJoinRequest.upsert({
        where: {
          projectId_userId: { projectId, userId: request.authUser!.id },
        },
        create: {
          projectId,
          userId: request.authUser!.id,
          status: "PENDING",
        },
        update: { status: "PENDING", reviewedAt: null },
      });
      response.status(201).json(joinRequest);
    } catch (error) {
      next(error);
    }
  });

  router.post("/:id/join-requests/:requestId/approve", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      const requestId = getRouteParam(request.params.requestId, "requestId");
      await requireProjectRole(prisma, request.authUser!.id, projectId, ["MANAGER"]);
      const decision = request.body.decision === "REJECT" ? "REJECTED" : "APPROVED";
      const joinRequest = await prisma.projectJoinRequest.findUnique({
        where: { id: requestId },
      });
      if (!joinRequest || joinRequest.projectId !== projectId) {
        throw httpError(404, "JOIN_REQUEST_NOT_FOUND", "Join request not found.");
      }
      await prisma.$transaction(async (transaction) => {
        await transaction.projectJoinRequest.update({
          where: { id: joinRequest.id },
          data: { status: decision, reviewedAt: new Date() },
        });
        if (decision === "APPROVED") {
          await transaction.projectMember.upsert({
            where: {
              projectId_userId: { projectId, userId: joinRequest.userId },
            },
            create: { projectId, userId: joinRequest.userId, role: "MEMBER" },
            update: { role: "MEMBER" },
          });
        }
      });
      response.json({ status: decision });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
