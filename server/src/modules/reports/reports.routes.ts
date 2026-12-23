import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import PDFDocument from "pdfkit";
import { getRouteParam } from "../../utils/http.js";

function httpError(status: number, code: string, message: string) {
  const error = new Error(message) as Error & { status: number; code: string };
  error.status = status;
  error.code = code;
  return error;
}

async function requireProjectReader(prisma: PrismaClient, userId: string, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { workspace: true },
  });
  if (!project || project.deletedAt) throw httpError(404, "PROJECT_NOT_FOUND", "Project not found.");
  if (project.workspace.ownerId === userId) return project;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  if (!member) throw httpError(403, "FORBIDDEN", "Project access is insufficient.");
  return project;
}

export function reportRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/:id/tasks.csv", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      await requireProjectReader(prisma, request.authUser!.id, projectId);
      const tasks = await prisma.task.findMany({
        where: { projectId, deletedAt: null },
        include: { assignee: { select: { name: true, email: true } } },
        orderBy: { position: "asc" },
      });
      const escapeCsv = (value: unknown) => {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
      };
      const lines = [
        ["Title", "Status", "Priority", "Assignee", "Due date"].map(escapeCsv).join(","),
        ...tasks.map((task) =>
          [
            task.title,
            task.status,
            task.priority,
            task.assignee?.name ?? "",
            task.dueDate?.toISOString().slice(0, 10) ?? "",
          ].map(escapeCsv).join(","),
        ),
      ];
      response.setHeader("Content-Type", "text/csv; charset=utf-8");
      response.setHeader("Content-Disposition", 'attachment; filename="tasks.csv"');
      response.send(lines.join("\r\n"));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id/report.pdf", async (request: Request, response: Response, next) => {
    try {
      const projectId = getRouteParam(request.params.id, "id");
      const project = await requireProjectReader(prisma, request.authUser!.id, projectId);
      const tasks = await prisma.task.findMany({
        where: { projectId, deletedAt: null },
        include: { assignee: { select: { name: true } } },
        orderBy: { position: "asc" },
      });
      const counts = {
        TODO: tasks.filter((task) => task.status === "TODO").length,
        IN_PROGRESS: tasks.filter((task) => task.status === "IN_PROGRESS").length,
        IN_REVIEW: tasks.filter((task) => task.status === "IN_REVIEW").length,
        DONE: tasks.filter((task) => task.status === "DONE").length,
      };
      const doc = new PDFDocument({ margin: 50 });
      response.setHeader("Content-Type", "application/pdf");
      response.setHeader("Content-Disposition", 'attachment; filename="project-report.pdf"');
      doc.pipe(response);
      doc.fontSize(20).text(project.name, { align: "left" });
      doc.moveDown();
      doc.fontSize(12).text(`Task total: ${tasks.length}`);
      doc.text(`To Do: ${counts.TODO}`);
      doc.text(`In Progress: ${counts.IN_PROGRESS}`);
      doc.text(`In Review: ${counts.IN_REVIEW}`);
      doc.text(`Done: ${counts.DONE}`);
      doc.moveDown();
      doc.fontSize(16).text("Tasks");
      tasks.forEach((task) => {
        doc.moveDown(0.35);
        doc.fontSize(11).text(
          `${task.title} | ${task.status} | ${task.priority} | ${task.assignee?.name ?? "Unassigned"}`,
        );
      });
      doc.end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
