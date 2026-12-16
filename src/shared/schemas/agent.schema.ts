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
const point = z.object({
  x: z.number().min(-1e7).max(1e7),
  y: z.number().min(-1e7).max(1e7),
});
/** A one-shot camera move for the open panel. */
export const viewSchema = z
  .object({
    scale: z.number().min(0.02).max(16).optional(),
    zoom: z.number().min(0.01).max(100).optional(),
    center: point.optional(),
    pan: point.optional(),
    nodeIds: z.array(z.string().min(1)).min(1).max(500).optional(),
    fit: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined && x !== false), "视角参数为空");
export type ViewRequest = z.infer<typeof viewSchema> & { id: string };
