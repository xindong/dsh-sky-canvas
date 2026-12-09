import { z } from "zod";

export const createCanvasSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

export type CreateCanvasInput = z.infer<typeof createCanvasSchema>;

export const renameCanvasSchema = z.object({ name: z.string().trim().min(1).max(60) }).strict();
