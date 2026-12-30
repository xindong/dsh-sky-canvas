import { z } from "zod";

const id = z.string().min(1).max(200);
const frameScope = z.strictObject({
  canvasId: id,
  frameId: id,
  rerun: z.boolean().default(false),
});
const nodeScope = z.strictObject({
  canvasId: id,
  nodeId: id,
  mode: z.enum(["only", "downstream"]).default("only"),
});
const selectionScope = z.strictObject({
  canvasId: id,
  nodeIds: z.array(id).min(1).max(64),
  rerun: z.boolean().default(false),
});
export const flowScope = z.union([frameScope, nodeScope, selectionScope]);
export const flowConfirmation = z.strictObject({
  id: z.uuid(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
  confirm: z.literal(true),
});
export const runId = z.strictObject({ id: z.uuid() });
export const flowDraft = z.object({
  intent: z.string().trim().max(8000).default(""),
  target: z.string().min(1).max(240),
  options: z.record(z.string(), z.string().max(64)).default({}),
});
export const llmDraft = z.object({
  prompt: z.string().trim().max(8000),
  outputFormat: z.enum(["text", "json"]).default("text"),
});
export const noteInput = z.object({ text: z.string().trim().min(1).max(8000) });
export type Scope = z.infer<typeof flowScope>;
export type Confirmation = z.infer<typeof flowConfirmation>;
export type FlowModel = { provider: string; model: string };
export type Step = {
  id: string;
  frameId?: string;
  type: "text" | "image" | "processing" | "llm";
  inputs: string[];
  prompt: string;
  state:
    | "input"
    | "cached"
    | "pending"
    | "running"
    | "succeeded"
    | "failed"
    | "blocked"
    | "cancelled"
    | "unknown";
  key: string;
  jobId?: string;
  output?: string;
  outputKind?: string;
  asset?: string;
  format?: "text" | "json";
  generation?: {
    providerId: string;
    model: string;
    params: Record<string, string>;
    connection: string;
  };
};
export type Plan = {
  canvasId: string;
  frameId?: string;
  nodeId?: string;
  mode?: "only" | "downstream";
  nodeIds?: string[];
  rerun: boolean;
  id: string;
  signature: string;
  graph: string;
  model?: FlowModel;
  steps: Step[];
  expires: number;
};
export type Run = Plan & {
  owner?: string;
  created: number;
  status: "running" | "cancelled" | "failed" | "succeeded" | "unknown";
};
