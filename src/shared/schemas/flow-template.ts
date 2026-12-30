import { z } from "zod";

const id = z.string().min(1).max(200);
export const saveTemplate = z.strictObject({
  canvasId: id,
  frameId: id,
  name: z.string().trim().min(1).max(100).optional(),
});
export const expandTemplate = z.strictObject({
  id: z.uuid(),
  canvasId: id,
  x: z.number().finite().min(-1e7).max(1e7).optional(),
  y: z.number().finite().min(-1e7).max(1e7).optional(),
});
export const removeTemplate = z.strictObject({ id: z.uuid() });
export type TemplateInfo = { id: string; name: string; created: number };
