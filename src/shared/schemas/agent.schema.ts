import { z } from "zod";

export const openCanvasSchema = z
  .object({
    canvas_id: z.string().min(1).max(64).optional(),
    create_name: z.string().trim().min(1).max(60).optional(),
  })
  .strict()
  .refine((v) => !(v.canvas_id && v.create_name), "canvas_id 与 create_name 不能同时传入");
export const filesSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(50) });
export const tidySchema = z.object({
  nodeIds: z.array(z.string().min(1)).min(2).max(500).optional(),
});
export const deletePairsSchema = z
  .array(z.object({ from: z.string().min(1), to: z.string().min(1) }))
  .max(500);
