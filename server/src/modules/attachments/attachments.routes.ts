import { randomUUID } from "node:crypto";
import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { Server as SocketServer } from "socket.io";
import { getRouteParam } from "../../utils/http.js";

const allowedMimeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
}

async function requireTaskProjectRole(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
  roles: Array<"MANAGER" | "MEMBER" | "VIEWER">,
) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: { project: { include: { workspace: true } } },
  });
  if (!task || task.deletedAt) throw httpError(404, "TASK_NOT_FOUND", "Task not found.");
  if (task.project.workspace.ownerId === userId) return task;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: task.projectId, userId } },
  });
  if (!member || !roles.includes(member.role)) {
    throw httpError(403, "FORBIDDEN", "Project access is insufficient.");
  }
  return task;
}

export function attachmentRouter(prisma: PrismaClient, io?: SocketServer) {
  const router = Router();
  const storageRoot = path.resolve(process.env.UPLOAD_DIR ?? "uploads");

  const upload = multer({
    storage: multer.diskStorage({
      destination: async (_request, _file, callback) => {
        try {
          await mkdir(storageRoot, { recursive: true });
          callback(null, storageRoot);
        } catch (error) {
          callback(error as Error, storageRoot);
        }
      },
      filename: (_request, file, callback) => {
        const safeExtension = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "");
        callback(null, `${randomUUID()}${safeExtension}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (!allowedMimeTypes.has(file.mimetype)) {
        const error = new Error("Unsupported file type.") as Error & {
          status: number;
          code: string;
        };
        error.status = 415;
        error.code = "UNSUPPORTED_FILE_TYPE";
        callback(error);
        return;
      }
      callback(null, true);
    },
  });

  router.get("/tasks/:taskId/attachments", async (request: Request, response: Response, next) => {
    try {
      const taskId = getRouteParam(request.params.taskId, "taskId");
      await requireTaskProjectRole(prisma, request.authUser!.id, taskId, ["MANAGER", "MEMBER", "VIEWER"]);
      const attachments = await prisma.attachment.findMany({
        where: { taskId },
        orderBy: { createdAt: "desc" },
      });
      response.json({ data: attachments });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/tasks/:taskId/attachments",
    async (request: Request, _response: Response, next) => {
      try {
        const taskId = getRouteParam(request.params.taskId, "taskId");
        await requireTaskProjectRole(prisma, request.authUser!.id, taskId, ["MANAGER", "MEMBER"]);
        next();
      } catch (error) {
        next(error);
      }
    },
    upload.single("file"),
    async (request: Request, response: Response, next) => {
      try {
        const taskId = getRouteParam(request.params.taskId, "taskId");
        await requireTaskProjectRole(prisma, request.authUser!.id, taskId, ["MANAGER", "MEMBER"]);
        if (!request.file) throw httpError(400, "FILE_REQUIRED", "A file is required.");

        let attachment;
        try {
          attachment = await prisma.attachment.create({
            data: {
              taskId,
              uploadedBy: request.authUser!.id,
              fileKey: path.basename(request.file.filename),
              mimeType: request.file.mimetype,
              size: request.file.size,
            },
          });
        } catch (error) {
          await unlink(request.file.path).catch(() => undefined);
          throw error;
        }
        request.app.locals.io?.to(`task:${taskId}`).emit("attachment:added", attachment);
        response.status(201).json(attachment);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/attachments/:id/download", async (request: Request, response: Response, next) => {
    try {
      const attachmentId = getRouteParam(request.params.id, "id");
      const attachment = await prisma.attachment.findUnique({
        where: { id: attachmentId },
        include: { task: true },
      });
      if (!attachment) throw httpError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found.");
      await requireTaskProjectRole(
        prisma,
        request.authUser!.id,
        attachment.taskId,
        ["MANAGER", "MEMBER", "VIEWER"],
      );
      response.download(path.join(storageRoot, attachment.fileKey), attachment.fileKey);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/attachments/:id", async (request: Request, response: Response, next) => {
    try {
      const attachmentId = getRouteParam(request.params.id, "id");
      const attachment = await prisma.attachment.findUnique({
        where: { id: attachmentId },
        include: { task: true },
      });
      if (!attachment) throw httpError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found.");
      await requireTaskProjectRole(
        prisma,
        request.authUser!.id,
        attachment.taskId,
        ["MANAGER", "MEMBER"],
      );
      await prisma.attachment.delete({ where: { id: attachment.id } });
      await unlink(path.join(storageRoot, attachment.fileKey)).catch(() => undefined);
      request.app.locals.io?.to(`task:${attachment.taskId}`).emit("attachment:deleted", { id: attachment.id });
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
