import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";

export function searchRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/search", async (request: Request, response: Response, next) => {
    try {
      const query = typeof request.query.q === "string" ? request.query.q.trim() : "";
      if (query.length < 2) {
        response.json({ data: [], total: 0 });
        return;
      }
      const userId = request.authUser!.id;
      const ownedOrMemberProjects = await prisma.project.findMany({
        where: {
          deletedAt: null,
          OR: [
            { workspace: { ownerId: userId } },
            { members: { some: { userId } } },
          ],
        },
        select: { id: true },
      });
      const projectIds = ownedOrMemberProjects.map((project) => project.id);
      const tasks = await prisma.task.findMany({
        where: {
          projectId: { in: projectIds },
          deletedAt: null,
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { description: { contains: query, mode: "insensitive" } },
          ],
        },
        take: 50,
        include: {
          project: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
        },
        orderBy: { updatedAt: "desc" },
      });
      response.json({ data: tasks, total: tasks.length });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
