import { z } from "zod";

export const projectCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(5000).optional(),
}).strict();

export const projectUpdateSchema = projectCreateSchema.partial().extend({
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
}).strict();
