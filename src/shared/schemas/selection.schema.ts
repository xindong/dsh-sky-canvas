import { z } from "zod";

export const selectionSchema = z
  .object({
    sessionId: z.string().min(1).max(200),
    canvasId: z.string().min(1).max(200),
    nodeIds: z.array(z.string().min(1).max(200)).max(1000),
  })
  .strict();
export type CanvasSelection = z.infer<typeof selectionSchema>;
