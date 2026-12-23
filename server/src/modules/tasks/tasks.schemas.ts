import { z } from "zod";

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(10000).optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  dueDate: z.iso.datetime().nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
  parentId: z.string().min(1).nullable().optional(),
}).strict();

export const taskUpdateSchema = taskCreateSchema.partial();

export const taskMoveSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]),
  position: z.number().int().min(0),
}).strict();

export const taskDependencySchema = z.object({
  dependsOnId: z.string().min(1),
}).strict();
