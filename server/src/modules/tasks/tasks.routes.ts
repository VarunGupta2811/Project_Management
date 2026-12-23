import { Router, type Request, type Response } from "express";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Server as SocketServer } from "socket.io";
import { createHmac } from "node:crypto";
import { getRouteParam } from "../../utils/http.js";
import {
  taskCreateSchema,
  taskDependencySchema,
  taskMoveSchema,
  taskUpdateSchema,
} from "./tasks.schemas.js";

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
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
  if (!project || project.deletedAt) throw httpError(404, "PROJECT_NOT_FOUND", "Project not found.");
  if (project.workspace.ownerId === userId) return project;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  if (!member || !roles.includes(member.role)) {
    throw httpError(403, "FORBIDDEN", "Project access is insufficient.");
  }
  return project;
}

async function hasDependencyPath(
  prisma: PrismaClient,
  startTaskId: string,
  targetTaskId: string,
): Promise<boolean> {
  const visited = new Set<string>();
  const stack = [startTaskId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === targetTaskId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const dependencies = await prisma.taskDependency.findMany({
      where: { taskId: current },
      select: { dependsOnId: true },
    });
    stack.push(...dependencies.map((dependency) => dependency.dependsOnId));
  }
  return false;
}

async function notifyTaskAssignee(
  prisma: PrismaClient,
  io: SocketServer | undefined,
  assigneeId: string | null | undefined,
  payload: Prisma.InputJsonValue,
) {
  if (!assigneeId) return;
  const notification = await prisma.notification.create({
    data: {
      userId: assigneeId,
      type: "TASK_ASSIGNED",
      payload,
    },
  });
  io?.to(`user:${assigneeId}`).emit("notification:created", notification);
}

export function taskRouter(prisma: PrismaClient, _io?: SocketServer) {
  const router = Router();

  router.get("/projects/:projectId/tasks", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.projectId, "projectId");
      await requireProjectRole(prisma, request.authUser!.id, projectId, [
        "MANAGER",
        "MEMBER",
        "VIEWER",
      ]);
      const pageParam = typeof request.query.page === "string" ? Number(request.query.page) : 1;
      const limitParam = typeof request.query.limit === "string" ? Number(request.query.limit) : 20;
      if (!Number.isInteger(pageParam) || pageParam < 1 || !Number.isInteger(limitParam) || limitParam < 1 || limitParam > 100) {
        throw httpError(422, "INVALID_PAGINATION", "Page and limit must be positive integers.");
      }
      const page = pageParam;
      const limit = limitParam;
      const where = {
        projectId,
        deletedAt: null,
        ...(typeof request.query.status === "string"
          ? (["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"].includes(request.query.status)
              ? { status: request.query.status as "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE" }
              : (() => { throw httpError(422, "INVALID_STATUS", "Invalid task status."); })())
          : {}),
        ...(typeof request.query.assigneeId === "string"
          ? { assigneeId: request.query.assigneeId }
          : {}),
        ...(typeof request.query.search === "string"
          ? {
              OR: [
                { title: { contains: request.query.search, mode: "insensitive" as const } },
                { description: { contains: request.query.search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      };
      const [data, total] = await Promise.all([
        prisma.task.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { position: "asc" },
          include: {
            assignee: { select: { id: true, name: true, email: true } },
            labels: true,
            dependenciesOn: true,
          },
        }),
        prisma.task.count({ where }),
      ]);
      response.json({ data, page, limit, total });
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects/:projectId/tasks", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.projectId, "projectId");
      await requireProjectRole(prisma, request.authUser!.id, projectId, [
        "MANAGER",
        "MEMBER",
      ]);
      const input = taskCreateSchema.parse(request.body);
      if (input.status === "DONE") {
        throw httpError(409, "APPROVAL_REQUIRED", "Only manager approval can create a task as Done.");
      }
      if (input.assigneeId) {
        const assigneeMember = await prisma.projectMember.findUnique({
          where: { projectId_userId: { projectId, userId: input.assigneeId } },
        });
        if (!assigneeMember) throw httpError(422, "INVALID_ASSIGNEE", "Assignee must be a project member.");
      }
      if (input.parentId) {
        const parent = await prisma.task.findUnique({ where: { id: input.parentId } });
        if (!parent || parent.projectId !== projectId || parent.deletedAt) {
          throw httpError(422, "INVALID_PARENT", "Parent task must belong to this project.");
        }
      }
      const task = await prisma.task.create({
        data: {
          projectId,
          creatorId: request.authUser!.id,
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
          ...(input.dueDate !== undefined
            ? { dueDate: input.dueDate === null ? null : new Date(input.dueDate) }
            : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        },
      });
      await notifyTaskAssignee(prisma, request.app.locals.io, input.assigneeId, {
        taskId: task.id,
        projectId,
        title: task.title,
        message: "You were assigned a task.",
      });
      request.app.locals.io?.to(`project:${projectId}`).emit("task:created", task);
      response.status(201).json(task);
    } catch (error) {
      next(error);
    }
  });

  router.get("/tasks/:id", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: {
          assignee: { select: { id: true, name: true, email: true } },
          creator: { select: { id: true, name: true, email: true } },
          subtasks: {
            include: {
              assignee: { select: { id: true, name: true, email: true } },
            },
          },
          dependenciesOn: true,
          dependencies: true,
          comments: {
            where: { deletedAt: null },
            include: { author: { select: { id: true, name: true, email: true } } },
            orderBy: { createdAt: "asc" },
          },
          attachments: true,
        },
      });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, [
        "MANAGER",
        "MEMBER",
        "VIEWER",
      ]);
      response.json(task);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tasks/:id", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER", "MEMBER"]);
      const input = taskUpdateSchema.parse(request.body);
      if (input.assigneeId !== undefined) {
        if (input.assigneeId !== null) {
          const assigneeMember = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId: task.projectId, userId: input.assigneeId } },
          });
          if (!assigneeMember) throw httpError(422, "INVALID_ASSIGNEE", "Assignee must be a project member.");
        }
      }
      if (input.parentId !== undefined) {
        if (input.parentId !== null) {
          const parent = await prisma.task.findUnique({ where: { id: input.parentId } });
          if (!parent || parent.projectId !== task.projectId || parent.deletedAt) {
            throw httpError(422, "INVALID_PARENT", "Parent task must belong to this project.");
          }
        }
      }
      if (input.status === "DONE") {
        throw httpError(409, "APPROVAL_REQUIRED", "Only manager approval can move a task to Done.");
      }
      const updated = await prisma.task.update({
        where: { id: task.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
          ...(input.dueDate !== undefined
            ? { dueDate: input.dueDate === null ? null : new Date(input.dueDate) }
            : {}),
        },
      });
      await notifyTaskAssignee(prisma, request.app.locals.io, input.assigneeId, {
        taskId: updated.id,
        projectId: updated.projectId,
        title: updated.title,
        message: "You were assigned a task.",
      });
      request.app.locals.io?.to(`project:${updated.projectId}`).emit("task:updated", updated);
      response.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tasks/:id/move", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER", "MEMBER"]);
      const input = taskMoveSchema.parse(request.body);
      if (input.status === "DONE") {
        throw httpError(409, "APPROVAL_REQUIRED", "Only manager approval can move a task to Done.");
      }
      const updated = await prisma.task.update({
        where: { id: task.id },
        data: { status: input.status, position: input.position },
      });
      request.app.locals.io?.to(`project:${task.projectId}`).emit("task:moved", updated);
      response.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/tasks/:id", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER", "MEMBER"]);
      await prisma.task.update({
        where: { id: task.id },
        data: { deletedAt: new Date() },
      });
      request.app.locals.io?.to(`project:${task.projectId}`).emit("task:deleted", { id: task.id });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.post("/tasks/:id/dependencies", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER", "MEMBER"]);
      const input = taskDependencySchema.parse(request.body);
      if (task.id === input.dependsOnId) {
        throw httpError(409, "INVALID_DEPENDENCY", "A task cannot depend on itself.");
      }
      const dependency = await prisma.task.findUnique({ where: { id: input.dependsOnId } });
      if (!dependency || dependency.projectId !== task.projectId || dependency.deletedAt) {
        throw httpError(422, "INVALID_DEPENDENCY", "Dependency must belong to this project.");
      }
      if (await hasDependencyPath(prisma, input.dependsOnId, task.id)) {
        throw httpError(409, "DEPENDENCY_CYCLE", "Adding this dependency would create a cycle.");
      }
      await prisma.taskDependency.create({
        data: { taskId: task.id, dependsOnId: input.dependsOnId },
      });
      response.status(201).json({ taskId: task.id, dependsOnId: input.dependsOnId });
    } catch (error) {
      next(error);
    }
  });

  router.delete("/tasks/:id/dependencies", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER", "MEMBER"]);
      const input = taskDependencySchema.parse(request.body);
      await prisma.taskDependency.delete({
        where: { taskId_dependsOnId: { taskId: task.id, dependsOnId: input.dependsOnId } },
      });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.post("/tasks/:id/approve", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.id, "id");
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
      await requireProjectRole(prisma, request.authUser!.id, task.projectId, ["MANAGER"]);
      if (task.assigneeId === request.authUser!.id) {
        throw httpError(409, "CONFLICT_OF_INTEREST", "A user cannot approve their own task.");
      }
      const incompleteDependencies = await prisma.taskDependency.findMany({
        where: {
          taskId: task.id,
          dependsOn: { status: { not: "DONE" }, deletedAt: null },
        },
        select: { dependsOnId: true },
      });
      if (incompleteDependencies.length > 0) {
        throw httpError(409, "DEPENDENCIES_INCOMPLETE", "All dependencies must be Done before approval.");
      }
      await prisma.$transaction(async (transaction) => {
        const secret = process.env.APPROVAL_HMAC_SECRET ?? process.env.SESSION_SECRET;
        if (!secret) throw httpError(503, "APPROVAL_DISABLED", "Approval signing is not configured.");
        const signature = createHmac("sha256", secret)
          .update(`${task.id}:${request.authUser!.id}:${Date.now()}`)
          .digest("hex");
        await transaction.approval.create({
          data: {
            taskId: task.id,
            approverId: request.authUser!.id,
            decision: "APPROVED",
            signature,
          },
        });
        await transaction.task.update({
          where: { id: task.id },
          data: { status: "DONE" },
        });
      });
      request.app.locals.io?.to(`project:${task.projectId}`).emit("task:updated", { id: task.id, status: "DONE" });
      response.status(201).json({ status: "APPROVED", taskId: task.id });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
