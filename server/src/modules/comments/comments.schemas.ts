import { z } from "zod";

export const commentCreateSchema = z.object({
  body: z.string().trim().min(1).max(5000),
}).strict();
