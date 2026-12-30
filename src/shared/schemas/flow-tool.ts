import { z } from "zod";
import { flowConfirmation, flowDraft, llmDraft, noteInput } from "./workflow.js";

const id = z.string().trim().min(1).max(200);
const ids = z.array(id).max(64);
const playbookIds = z
  .array(id)
  .max(8)
  .transform((list) => [...new Set(list)]);
const name = z.string().trim().min(1).max(100);
const position = z.number().finite().min(-1e7).max(1e7);
const at = { x: position.optional(), y: position.optional() };
const connections = z.array(z.strictObject({ from: id, to: id })).max(512);
const common = { ref: id, name: name.optional() };
const from = ids.default([]);
const generation = {
  intent: flowDraft.shape.intent,
  connectionId: z.uuid(),
  model: id,
  params: flowDraft.shape.options,
  playbookIds: playbookIds.optional(),
};
const step = z.discriminatedUnion("kind", [
  z
    .strictObject({
      ...common,
      kind: z.literal("text"),
      text: noteInput.shape.text.optional(),
      content: noteInput.shape.text.optional(),
    })
    .refine((v) => Boolean(v.text ?? v.content)),
  z
    .strictObject({
      ...common,
      kind: z.literal("image"),
      assetId: id.optional(),
      fromNodeId: id.optional(),
    })
    .refine((v) => !!v.assetId !== !!v.fromNodeId),
  z.strictObject({ ...common, kind: z.literal("llm"), from, ...llmDraft.shape }),
  z.strictObject({ ...common, kind: z.literal("generate"), from, ...generation }),
]);
const steps = z.array(step).max(64);
const update = z.strictObject({
  id,
  name: name.optional(),
  text: noteInput.shape.text.optional(),
  content: noteInput.shape.text.optional(),
  prompt: llmDraft.shape.prompt.removeDefault().optional(),
  outputFormat: llmDraft.shape.outputFormat.removeDefault().optional(),
  playbookIds: playbookIds.optional(),
  intent: generation.intent.removeDefault().optional(),
  connectionId: generation.connectionId.optional(),
  model: id.optional(),
  params: generation.params.removeDefault().optional(),
  primaryAssetId: id.optional(),
  coverIndex: z.number().int().min(0).max(63).optional(),
});
const type = z.literal("flow");
const description = z.string().max(8000).optional();
export const readFlows = z.strictObject({
  type: z.literal("flows"),
  query: name.optional(),
  id: z.uuid().optional(),
});
export const writeFlow = z.discriminatedUnion("op", [
  z.strictObject({
    type,
    op: z.literal("create"),
    name,
    description,
    ...at,
    steps: steps.min(1),
    connections: connections.default([]),
  }),
  z.strictObject({
    type,
    op: z.literal("edit"),
    frameId: id,
    name: name.optional(),
    description,
    addSteps: steps.default([]),
    updateSteps: z.array(update).max(64).default([]),
    removeNodeIds: ids.default([]),
    addConnections: connections.default([]),
    removeConnections: connections.default([]),
    relayout: z.boolean().default(false),
  }),
  z.strictObject({ type, op: z.literal("deploy"), flowId: z.uuid(), ...at }),
  z.strictObject({
    type,
    op: z.literal("save"),
    frameId: id,
    name: name.optional(),
    description: z.string().trim().max(400).optional(),
  }),
]);
export type FlowWrite = z.infer<typeof writeFlow>;
export type Addition = z.infer<typeof step>;
export type Change = z.infer<typeof update>;

export const runAction = z.discriminatedUnion("action", [
  z
    .strictObject({
      action: z.literal("preview"),
      frame_id: id.optional(),
      node_id: id.optional(),
      node_mode: z.enum(["only", "downstream"]).optional(),
      node_ids: z.array(id).min(1).max(64).optional(),
      rerun: z.boolean().default(false),
    })
    .refine(
      (v) =>
        Number(!!v.frame_id) + Number(!!v.node_id) + Number(!!v.node_ids?.length) === 1 &&
        (!v.node_mode || !!v.node_id),
      "Specify exactly one of frame_id, node_id, or node_ids",
    ),
  z.strictObject({
    action: z.literal("confirm"),
    confirmation_id: z.uuid(),
    signature: flowConfirmation.shape.signature,
    confirm: z.literal(true),
  }),
  z.strictObject({
    action: z.literal("status"),
    run_id: z.uuid().optional(),
    wait_seconds: z.number().int().min(0).max(30).default(0),
  }),
  z.strictObject({ action: z.literal("cancel"), run_id: z.uuid() }),
]);
