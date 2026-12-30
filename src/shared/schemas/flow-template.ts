import { z } from "zod";

const id = z.string().min(1).max(200);
export const saveTemplate = z.strictObject({
  canvasId: id,
  frameId: id,
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(400).optional(),
});
export const expandTemplate = z.strictObject({
  id: z.uuid(),
  canvasId: id,
  x: z.number().finite().min(-1e7).max(1e7).optional(),
  y: z.number().finite().min(-1e7).max(1e7).optional(),
});
export const removeTemplate = z.strictObject({ id: z.uuid() });
export const templateIdParam = z.strictObject({ id: z.uuid() });
export const importTemplate = z.object({ record: z.unknown().optional() }).passthrough();

export type TemplateSlotSummary = { id: string; name: string; type: "text" | "image" };
export type TemplateStepSummary = {
  id: string;
  name: string;
  type: "llm" | "processing";
  from: string[];
};
export type TemplateInfo = {
  id: string;
  name: string;
  description: string;
  created: number;
  slotCount: number;
  stepCount: number;
  slots: TemplateSlotSummary[];
  steps: TemplateStepSummary[];
  uses: number;
};
export type ExportedTemplate = TemplateInfo & {
  version: 1;
  createdAt: string;
  updatedAt: string;
  template: {
    version: 1;
    frame: { name: string; width: number; height: number; description: string };
    nodes: Array<{
      id: string;
      type: string;
      name?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      props: unknown;
      assetRefs?: unknown;
    }>;
    connections: Array<{ source: string; target: string; kind: "data" }>;
  };
};
