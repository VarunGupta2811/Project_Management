import { z } from "zod";

export const workspaceCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
});

export const workspaceInvitationSchema = z.object({
  email: z.email().trim().toLowerCase(),
});

export const workspaceMemberSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER", "VIEWER"]),
});
