import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type { Server as SocketServer } from "socket.io";
import { getRouteParam } from "../../utils/http.js";

export function notificationRouter(prisma: PrismaClient, _io?: SocketServer) {
  const router = Router();

  router.get("/notifications", async (request: Request, response: Response, next) => {
    try {
      const limitParam = typeof request.query.limit === "string" ? Number(request.query.limit) : 50;
      if (!Number.isInteger(limitParam) || limitParam < 1 || limitParam > 100) {
        response.status(422).json({ code: "INVALID_PAGINATION", message: "Limit must be a positive integer." });
        return;
      }
      const data = await prisma.notification.findMany({
        where: { userId: request.authUser!.id },
        orderBy: { createdAt: "desc" },
        take: limitParam,
      });
      response.json({
        data,
        unread: data.filter((notification) => notification.readAt === null).length,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/notifications/read-all", async (request: Request, response: Response, next) => {
    try {
      await prisma.notification.updateMany({
        where: { userId: request.authUser!.id, readAt: null },
        data: { readAt: new Date() },
      });
      request.app.locals.io?.to(`user:${request.authUser!.id}`).emit("notification:updated");
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.patch("/notifications/:id/read", async (request: Request, response: Response, next) => {
    try {
      const notificationId = getRouteParam(request.params.id, "id");
      const notification = await prisma.notification.findFirst({
        where: { id: notificationId, userId: request.authUser!.id },
      });
      if (!notification) {
        response.status(404).json({
          code: "NOTIFICATION_NOT_FOUND",
          message: "Notification not found.",
        });
        return;
      }
      const updated = await prisma.notification.update({
        where: { id: notification.id },
        data: { readAt: new Date() },
      });
      request.app.locals.io?.to(`user:${request.authUser!.id}`).emit("notification:updated", updated);
      response.json(updated);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
