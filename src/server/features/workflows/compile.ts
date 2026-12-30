import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { BoardDocument } from "pixiboardjs/core";
import { frameLinks } from "../../../shared/board/flow-links.js";
import {
  capability,
  currentProvider,
  generationSchema,
} from "../../../shared/schemas/generation.js";
import {
  type FlowModel,
  flowDraft,
  llmDraft,
  noteInput,
  type Plan,
  type Step,
} from "../../../shared/schemas/workflow.js";
import { assetItems, providers } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { loadDocument } from "../canvases/documents.js";
import { nodeOrder } from "./node-scope.js";
import { resolveStepPlaybooks } from "./step-playbooks.js";

export function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export class FlowError extends Error {}
export function reject(code: string): never {
  throw new FlowError(code);
}
type Node = BoardDocument["nodes"][number];
export function order(doc: BoardDocument, frame: string) {
  if (!doc.nodes.some((n) => n.id === frame && n.type === "frame")) reject("frame");
  const nodes = doc.nodes.filter((n) => n.parentId === frame);
  if (!nodes.length || nodes.length > 64) reject("size");
  if (new Set(nodes.map((n) => n.id)).size !== nodes.length) reject("duplicate_node");
  const incoming = new Map(nodes.map((n) => [n.id, [] as string[]]));
  for (const edge of frameLinks(doc)) {
    const ids = incoming.get(edge.target);
    if (!ids) continue;
    if (ids.includes(edge.source)) reject("duplicate_edge");
    ids.push(edge.source);
  }
  const done = new Set<string>();
  const ordered: Array<{ node: Node; inputs: string[]; cached?: Step; kind?: string }> = [];
  while (done.size < nodes.length) {
    const next = nodes.find(
      (n) => !done.has(n.id) && incoming.get(n.id)?.every((id) => done.has(id)),
    );
    if (!next) reject("cycle");
    done.add(next.id);
    ordered.push({ node: next, inputs: incoming.get(next.id) ?? [] });
  }
  return ordered;
}
export async function compile(
  tx: AssetTransaction,
  scope: Pick<Plan, "canvasId" | "frameId" | "nodeId" | "mode" | "nodeIds"> & { rerun?: boolean },
  model?: FlowModel,
  pinned?: Step[],
) {
  const doc = await loadDocument(tx, scope.canvasId);
  if (!doc) reject("canvas");
  const steps: Step[] = [];
  const v8Keys = new Map<string, string>();
  const outputKind = new Map<string, string>();
  const subgraph = Boolean(scope.nodeId || scope.nodeIds?.length);
  const { ordered, frameId } = subgraph
    ? await nodeOrder(tx, doc, scope.canvasId, scope, pinned)
    : { ordered: order(doc, scope.frameId ?? reject("frame")), frameId: scope.frameId };
  for (const { node, inputs, cached, kind } of ordered) {
    const { id, type } = node;
    if (cached && kind) {
      steps.push(cached);
      v8Keys.set(id, cached.key);
      outputKind.set(id, kind);
      continue;
    }
    const images = inputs.filter((i) => outputKind.get(i) === "image");
    if (inputs.some((i) => !["image", "text"].includes(outputKind.get(i) ?? "")))
      reject("unsupported_input");
    const base = { id, inputs, key: "", prompt: "" };
    let step: Step;
    let pbDigest: Array<[string, string, string]> | undefined;
    if (type === "text") {
      const { text } = noteInput.parse(node.props);
      step = { ...base, type, state: "input", output: text };
      outputKind.set(id, "text");
    } else if (type === "image") {
      const asset = node.assetRefs?.primary?.assetId;
      if (!asset) reject("image");
      const row = await tx.select().from(assetItems).where(eq(assetItems.id, asset)).get();
      if (row?.kind !== "image" || !["image/png", "image/jpeg", "image/webp"].includes(row.mime))
        reject("image");
      step = { ...base, type, state: "input", asset };
      outputKind.set(id, "image");
    } else if (type === "llm") {
      if (!model) reject("model");
      const { prompt, outputFormat, playbookIds } = llmDraft.parse(node.props);
      const pbs = await resolveStepPlaybooks(tx, playbookIds);
      const hasBody = pbs.some((p) => p.body.trim().length > 0);
      if (images.length || (!inputs.length && !prompt && !hasBody)) reject("llm_input");
      if (pbs.length) pbDigest = pbs.map((p) => [p.id, p.updatedAt ?? "", p.body]);
      step = {
        ...base,
        type,
        state: "pending",
        prompt,
        ...(pbs.length ? { playbookIds: pbs.map((p) => p.id) } : {}),
        format: outputFormat,
      };
      outputKind.set(id, "text");
    } else if (type === "processing") {
      const draft = flowDraft.parse((node.props as { draft?: unknown })?.draft);
      const pbs = await resolveStepPlaybooks(tx, draft.playbookIds);
      const hasBody = pbs.some((p) => p.body.trim().length > 0);
      if (pbs.length) pbDigest = pbs.map((p) => [p.id, p.updatedAt ?? "", p.body]);
      if (draft.target.split("/").length !== 2) reject("provider");
      const [providerId, name] = draft.target.split("/");
      const fallbackPrompt = hasBody ? "playbook" : inputs.length > images.length ? "upstream" : "";
      const input = generationSchema.parse({
        id: randomUUID(),
        providerId,
        model: name,
        params: draft.options,
        prompt: draft.intent || fallbackPrompt,
        sources: images,
      });
      const row = await tx.select().from(providers).where(eq(providers.id, providerId)).get();
      if (!row || !currentProvider(row.config).models.includes(input.model)) reject("provider");
      const spec = capability(input.model);
      if (
        Object.entries(input.params).some(
          ([k, v]) => spec.hints[k].length && !spec.hints[k].includes(v),
        )
      )
        reject("parameters");
      step = {
        ...base,
        type,
        state: "pending",
        prompt: draft.intent,
        ...(pbs.length ? { playbookIds: pbs.map((p) => p.id) } : {}),
        generation: { providerId, model: input.model, params: input.params, connection: hash(row) },
      };
      outputKind.set(id, spec.kind);
    } else reject("unsupported_node");
    const { id: stepId, ...restStep } = step;
    const v8Step = node.parentId
      ? { id: stepId, frameId: node.parentId, ...restStep, key: "" }
      : { ...step, key: "" };
    const v8In = inputs.map((i) => v8Keys.get(i));
    const curIn = inputs.map((i) => steps.find((s) => s.id === i)?.key);
    v8Keys.set(id, hash(pbDigest ? [v8Step, model, v8In, pbDigest] : [v8Step, model, v8In]));
    step.key = hash(pbDigest ? [step, model, curIn, pbDigest] : [step, model, curIn]);
    if (node.parentId) step.frameId = node.parentId;
    steps.push(step);
  }
  if (!steps.some((s) => s.state === "pending")) reject("empty");
  const keys = steps.map((s) =>
    s.state === "cached" ? [s.key, s.output, s.asset, s.jobId] : s.key,
  );
  const v8GraphKeys = steps.map((s) => {
    const k = v8Keys.get(s.id) ?? s.key;
    return s.state === "cached" ? [k, s.output, s.asset, s.jobId] : k;
  });
  const graphKey = scope.nodeIds?.length
    ? [frameId, scope.nodeIds, keys]
    : scope.nodeId
      ? scope.mode && scope.mode !== "only"
        ? [frameId, scope.mode, keys]
        : [frameId, keys]
      : keys;
  const graph = hash(graphKey);
  const v8Graph = hash(subgraph ? [frameId, scope.mode, scope.nodeIds, v8GraphKeys] : v8GraphKeys);
  return { doc, frameId, steps, graph, graphs: [graph, v8Graph] };
}
