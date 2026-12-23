import "dotenv/config";
import http from "node:http";
import { Server as SocketServer } from "socket.io";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 4000);
const app = createApp();
const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, {
  cors: {
    origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  },
});
app.locals.io = io;

const prisma = app.locals.prisma;
const sessionMiddleware = app.locals.sessionMiddleware;
io.engine.use((request: any, response: any, next: (error?: unknown) => void) => {
  sessionMiddleware(request, response, next);
});

io.on("connection", (socket) => {
  const request = socket.request as any;
  const userId = request.session?.userId as string | undefined;
  if (!userId) {
    socket.disconnect(true);
    return;
  }

  void prisma.session
    .findUnique({ where: { id: request.sessionID } })
    .then((session: { isActive: boolean; expiresAt: Date; userId: string } | null) => {
      if (!session?.isActive || session.expiresAt <= new Date() || session.userId !== userId) {
        socket.disconnect(true);
        return;
      }

      socket.join(`user:${userId}`);

      socket.on("join:project", (payload: { projectId?: string }) => {
        const projectId = payload?.projectId;
        if (!projectId) return;
        void (async () => {
          const project = await prisma.project.findUnique({
            where: { id: projectId },
            include: { workspace: true },
          });
          if (!project || project.deletedAt) return;
          if (project.workspace.ownerId !== userId) {
            const member = await prisma.projectMember.findUnique({
              where: { projectId_userId: { projectId, userId } },
            });
            if (!member) return;
          }
          await socket.join(`project:${projectId}`);
        })();
      });

      socket.on("join:task", (payload: { taskId?: string }) => {
        const taskId = payload?.taskId;
        if (!taskId) return;
        void (async () => {
          const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { project: { include: { workspace: true } } },
          });
          if (!task || task.deletedAt) return;
          if (task.project.workspace.ownerId !== userId) {
            const [projectMember, workspaceMember] = await Promise.all([
              prisma.projectMember.findUnique({
                where: { projectId_userId: { projectId: task.projectId, userId } },
              }),
              prisma.workspaceMember.findUnique({
                where: { workspaceId_userId: { workspaceId: task.project.workspaceId, userId } },
              }),
            ]);
            if (!projectMember && !workspaceMember) return;
          }
          await socket.join(`task:${taskId}`);
        })();
      });
    })
    .catch(() => socket.disconnect(true));
});

httpServer.listen(port, () => {
  console.log(`TaskFlow API listening on http://localhost:${port}`);
});
