import { eq } from "drizzle-orm";
import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { scopeLinks } from "../../../shared/board/flow-links.js";
import type { Step } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, workflowRuns } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { hash, reject } from "./compile.js";

export async function successfulOutput(tx: AssetTransaction, canvasId: string, node: BoardNode) {
  const props = node.props as {
    runId?: string;
    status?: string;
    generationId?: string;
    output?: string;
  };
  if (props.status !== "succeeded" || typeof props.runId !== "string") return;
  const run = (await tx.select().from(workflowRuns).where(eq(workflowRuns.id, props.runId)).get())
    ?.data;
  if (run?.canvasId !== canvasId || run.frameId !== node.parentId) return;
  const old = run.steps.find((step) => step.id === node.id && step.state === "succeeded");
  if (!old || old.type !== node.type) return;
  if (old.type === "llm" && old.output && old.output === props.output)
    return { step: old, kind: "text" };
  if (old.type !== "processing" || !old.jobId || old.jobId !== props.generationId) return;
  const primary = node.assetRefs?.primary?.assetId;
  const job = (await tx.select().from(jobs).where(eq(jobs.id, old.jobId)).get())?.data;
  if (
    job?.status !== "succeeded" ||
    job.flow?.runId !== run.id ||
    job.nodeId !== node.id ||
    job.canvasId !== canvasId ||
    !primary ||
    !job.assetIds?.includes(primary)
  )
    return;
  const asset = await tx.select().from(assetItems).where(eq(assetItems.id, primary)).get();
  if (!asset) return;
  return {
    step: {
      ...old,
      asset: primary,
      key: primary === old.asset ? old.key : hash([old.key, primary]),
    },
    kind: asset.kind,
  };
}

export async function nodeOrder(
  tx: AssetTransaction,
  doc: BoardDocument,
  canvasId: string,
  targetId: string,
  pinned?: Step[],
) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const target = byId.get(targetId);
  if (!target || !["llm", "processing"].includes(target.type)) reject("node");
  const frameId = target.parentId;
  const incoming = new Map<string, string[]>();
  for (const edge of scopeLinks(doc, frameId)) {
    if (byId.get(edge.target)?.parentId !== frameId) continue;
    const ids = incoming.get(edge.target) ?? [];
    ids.push(edge.source);
    incoming.set(edge.target, ids);
  }
  const path = new Set<string>();
  const checked = new Set<string>();
  const ordered: { node: BoardNode; inputs: string[]; cached?: Step; kind?: string }[] = [];
  async function visit(id: string) {
    if (path.has(id)) reject("cycle");
    if (checked.has(id)) return;
    if (checked.size + path.size >= 64) reject("size");
    const node = byId.get(id);
    if (!node || node.parentId !== frameId) reject("scope");
    path.add(id);
    const executable = node.type === "llm" || node.type === "processing";
    if (id !== targetId && executable) {
      const saved = pinned?.find(
        (s) => s.id === id && s.type === node.type && s.state === "cached",
      );
      const prior = pinned ? undefined : await successfulOutput(tx, canvasId, node);
      const old = saved ?? prior?.step;
      if (old) {
        const { type, key, asset, jobId, output } = old;
        const cached: Step = {
          id,
          type,
          inputs: [],
          prompt: "",
          state: "cached",
          key,
          asset,
          jobId,
          output,
        };
        const kind = saved?.outputKind ?? prior?.kind;
        cached.outputKind = kind;
        ordered.push({ node, inputs: [], cached, kind });
        path.delete(id);
        checked.add(id);
        return;
      }
    }
    const inputs = executable ? (incoming.get(id) ?? []) : [];
    if (new Set(inputs).size !== inputs.length) reject("duplicate_edge");
    for (const input of inputs) await visit(input);
    ordered.push({ node, inputs });
    path.delete(id);
    checked.add(id);
  }
  await visit(targetId);
  return { frameId, ordered };
}
