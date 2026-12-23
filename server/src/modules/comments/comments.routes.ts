import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { Server as SocketServer } from "socket.io";
import { getRouteParam } from "../../utils/http.js";
import { commentCreateSchema } from "./comments.schemas.js";

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
}

async function requireTaskAccess(prisma: PrismaClient, userId: string, taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: { project: { include: { workspace: true } } },
  });
  if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
  if (task.project.workspace.ownerId === userId) return task;
  const projectMember = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: task.projectId, userId } },
  });
  if (!projectMember) {
    throw httpError(403, "FORBIDDEN", "Task access is insufficient.");
  }
  return task;
}

export function commentRouter(prisma: PrismaClient, _io?: SocketServer) {
  const router = Router();

  router.get("/tasks/:taskId/comments", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.taskId, "taskId");
      const task = await requireTaskAccess(prisma, request.authUser!.id, taskId);
      const comments = await prisma.comment.findMany({
        where: { taskId: task.id, deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { author: { select: { id: true, name: true } } },
      });
      response.json({ data: comments });
    } catch (error) {
      next(error);
    }
  });

  router.post("/tasks/:taskId/comments", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.taskId, "taskId");
      const input = commentCreateSchema.parse(request.body);
      const task = await requireTaskAccess(prisma, request.authUser!.id, taskId);
      const projectMember = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId: task.projectId, userId: request.authUser!.id } },
      });
      if (task.project.workspace.ownerId !== request.authUser!.id &&
          (!projectMember || projectMember.role === "VIEWER")) {
        throw httpError(403, "FORBIDDEN", "Comments require member or manager access.");
      }
      const comment = await prisma.comment.create({
        data: {
          taskId: task.id,
          authorId: request.authUser!.id,
          body: input.body,
        },
        include: { author: { select: { id: true, name: true } } },
      });
      request.app.locals.io?.to(`task:${task.id}`).emit("comment:created", comment);
      request.app.locals.io?.to(`project:${task.projectId}`).emit("task:commented", {
        taskId: task.id,
        comment,
      });
      const recipients = new Set<string>();
      if (task.assigneeId && task.assigneeId !== request.authUser!.id) recipients.add(task.assigneeId);
      if (task.creatorId !== request.authUser!.id) recipients.add(task.creatorId);
      for (const recipientId of recipients) {
        const notification = await prisma.notification.create({
          data: {
            userId: recipientId,
            type: "TASK_COMMENT",
            payload: {
              taskId: task.id,
              projectId: task.projectId,
              title: task.title,
              message: "A comment was added to your task.",
            },
          },
        });
        request.app.locals.io?.to(`user:${recipientId}`).emit("notification:created", notification);
      }
      response.status(201).json(comment);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
