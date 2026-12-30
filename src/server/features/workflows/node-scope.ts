import { eq } from "drizzle-orm";
import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { frameLinks, scopeLinks } from "../../../shared/board/flow-links.js";
import type { Step } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, workflowRuns } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { hash, reject } from "./compile.js";

export type SubgraphScope = {
  nodeId?: string;
  mode?: "only" | "downstream";
  nodeIds?: string[];
  rerun?: boolean;
};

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
  if (run?.canvasId !== canvasId) return;
  const old = run.steps.find((step) => step.id === node.id && step.state === "succeeded");
  if (!old || old.type !== node.type || (old.frameId ?? run.frameId) !== node.parentId) return;
  if (old.type === "llm" && old.output && old.output === props.output)
    return { step: old, kind: "text", runSteps: run.steps };
  if (old.type !== "processing" || !old.jobId || old.jobId !== props.generationId) return;
  const primary = node.assetRefs?.primary?.assetId;
  const job = (await tx.select().from(jobs).where(eq(jobs.id, old.jobId)).get())?.data;
  if (
    job?.status !== "succeeded" ||
    job.flow?.runId !== run.id ||
    job.flow?.frameId !== node.parentId ||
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
    runSteps: run.steps,
  };
}

const isExec = (type: string) => type === "llm" || type === "processing";

export async function nodeOrder(
  tx: AssetTransaction,
  doc: BoardDocument,
  canvasId: string,
  scope: SubgraphScope,
  pinned?: Step[],
) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const edge of [...frameLinks(doc), ...scopeLinks(doc, undefined)]) {
    const a = byId.get(edge.source),
      b = byId.get(edge.target);
    if (!a || !b || a.parentId !== b.parentId) continue;
    incoming.set(b.id, [...(incoming.get(b.id) ?? []), a.id]);
    outgoing.set(a.id, [...(outgoing.get(a.id) ?? []), b.id]);
  }
  const targets = new Set<string>();
  const scopes = new Set<string | undefined>();
  if (scope.nodeId) {
    const anchor = byId.get(scope.nodeId);
    if (!anchor || !isExec(anchor.type)) reject("node");
    scopes.add(anchor.parentId);
    targets.add(anchor.id);
    if (scope.mode === "downstream") {
      const seen = new Set<string>(),
        stack = new Set<string>();
      const walkDown = (id: string) => {
        if (stack.has(id)) reject("cycle");
        if (seen.has(id)) return;
        stack.add(id);
        seen.add(id);
        const node = byId.get(id);
        if (node && isExec(node.type)) targets.add(id);
        for (const next of outgoing.get(id) ?? []) walkDown(next);
        stack.delete(id);
      };
      walkDown(anchor.id);
    }
  } else if (scope.nodeIds?.length) {
    for (const rawId of scope.nodeIds) {
      const item = byId.get(rawId);
      if (!item) reject("node");
      if (item.type === "frame") {
        scopes.add(item.id);
        for (const child of doc.nodes)
          if (child.parentId === item.id && isExec(child.type)) targets.add(child.id);
      } else {
        scopes.add(item.parentId);
        if (isExec(item.type)) targets.add(item.id);
      }
    }
    if (!targets.size) reject("node");
  } else reject("node");

  const path = new Set<string>();
  const checked = new Set<string>();
  const ordered: { node: BoardNode; inputs: string[]; cached?: Step; kind?: string }[] = [];
  async function visit(id: string) {
    if (path.has(id)) reject("cycle");
    if (checked.has(id)) return;
    if (checked.size + path.size >= 64) reject("size");
    const node = byId.get(id);
    if (!node || node.type === "frame") reject("scope");
    path.add(id);
    const executable = isExec(node.type);
    if (!targets.has(id) && executable && !scope.rerun) {
      const saved = pinned?.find(
        (s) => s.id === id && s.type === node.type && s.state === "cached",
      );
      const prior = pinned ? undefined : await successfulOutput(tx, canvasId, node);
      const old = saved ?? prior?.step;
      if (old) {
        const { type, key, asset, jobId, output } = old;
        const kind = saved?.outputKind ?? prior?.kind;
        const cached: Step = {
          id,
          ...(node.parentId ? { frameId: node.parentId } : {}),
          type,
          inputs: [],
          prompt: "",
          state: "cached",
          key,
          asset,
          jobId,
          output,
          outputKind: kind,
        };
        ordered.push({ node, inputs: [], cached, kind });
        path.delete(id);
        checked.add(id);
        return;
      }
    }
    const inputs = executable ? (incoming.get(id) ?? []) : [];
    if (new Set(inputs).size !== inputs.length) reject("duplicate_edge");
    for (const input of inputs) {
      if (byId.get(input)?.parentId !== node.parentId) reject("scope");
      await visit(input);
    }
    ordered.push({ node, inputs });
    path.delete(id);
    checked.add(id);
  }
  for (const n of doc.nodes) if (targets.has(n.id)) await visit(n.id);
  const frameId = scopes.size === 1 ? [...scopes][0] : undefined;
  return { frameId, ordered };
}
