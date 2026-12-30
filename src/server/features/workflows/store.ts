import { and, desc, eq, sql } from "drizzle-orm";
import type { FlowModel, Plan, Run, Scope, Step } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, workflowRuns as table } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { maxReferenceBytes } from "../generation/limits.js";
import { compileFrame, hash, reject } from "./compile.js";

export function record(tx: Pick<AssetTransaction, "select">, id: string) {
  return tx.select().from(table).where(eq(table.id, id)).get();
}
export async function latest(tx: AssetTransaction, scope: Scope) {
  return (
    await tx
      .select()
      .from(table)
      .where(and(eq(table.canvasId, scope.canvasId), eq(table.frameId, scope.frameId)))
      .orderBy(desc(table.created), sql`rowid desc`)
      .limit(1)
      .get()
  )?.data;
}
export async function save(tx: AssetTransaction, run: Run) {
  const { id, canvasId, frameId, status, created } = run;
  await tx
    .insert(table)
    .values({ id, canvasId, frameId, status, created, data: run })
    .onConflictDoUpdate({ target: table.id, set: { status, data: run } });
}
// A manual vendor lookup or download retry may resolve an uncertain step.
// Reconcile the recorded identity only. Never submit or resume downstream work here.
async function refreshUnknown(tx: AssetTransaction, run: Run) {
  for (const step of run.steps) {
    if (step.state !== "unknown" || !step.jobId) continue;
    const job = (await tx.select().from(jobs).where(eq(jobs.id, step.jobId)).get())?.data;
    if (job?.flow?.runId !== run.id || job.nodeId !== step.id || job.canvasId !== run.canvasId)
      continue;
    if (job.status === "succeeded" && job.assetId) {
      step.state = "succeeded";
      step.asset = job.assetId;
    } else if (job.status === "cancelled" || job.status === "failed") step.state = job.status;
  }
  if (run.steps.some((s) => s.state === "unknown")) return;
  run.status = run.steps.every((s) => ["cached", "input", "succeeded"].includes(s.state))
    ? "succeeded"
    : "failed";
  await save(tx, run);
}
export async function plan(
  tx: AssetTransaction,
  scope: Scope,
  id: string,
  expires: number,
  model?: FlowModel,
): Promise<Plan> {
  const previous = await latest(tx, scope);
  if (previous?.status === "unknown") await refreshUnknown(tx, previous);
  if (previous?.status === "running" || previous?.status === "unknown") reject(previous.status);
  const { doc, steps, graph } = await compileFrame(tx, scope, model);
  const changed = new Set<string>();
  for (const s of steps) {
    if (s.state === "input") continue;
    const node = doc.nodes.find((n) => n.id === s.id);
    const props = node?.props as { generationId?: string; status?: string; output?: string };
    if (!["idle", "succeeded", "failed", "cancelled"].includes(props.status ?? "")) reject("busy");
    const old = previous?.steps.find((o) => o.id === s.id);
    if (
      scope.rerun ||
      old?.key !== s.key ||
      !["succeeded", "cached"].includes(old.state) ||
      s.inputs.some((i) => changed.has(i) || steps.find((v) => v.id === i)?.state === "pending")
    )
      continue;
    if (s.type === "llm") {
      if (!old.output || old.output !== props.output) continue;
      s.output = old.output;
    } else {
      if (!old.jobId || old.jobId !== props.generationId || props.status !== "succeeded") continue;
      const job = (await tx.select().from(jobs).where(eq(jobs.id, old.jobId)).get())?.data;
      const primary = node?.assetRefs?.primary?.assetId;
      if (job?.status !== "succeeded" || !primary || !job.assetIds?.includes(primary)) continue;
      s.jobId = job.id;
      s.asset = primary;
      // A newly selected primary invalidates downstream cache entries.
      if (primary !== old.asset) changed.add(s.id);
    }
    s.state = "cached";
  }
  // Only known, pinned inputs count here. Recheck dynamic outputs at execution.
  for (const step of steps) {
    if (step.type !== "processing" || step.state !== "pending") continue;
    let total = 0;
    for (const id of step.inputs) {
      const asset = steps.find((s) => s.id === id)?.asset;
      if (!asset) continue;
      const row = await tx
        .select({ size: assetItems.size })
        .from(assetItems)
        .where(eq(assetItems.id, asset))
        .get();
      if (!row) reject("reference_size");
      total += row.size;
      if (total > maxReferenceBytes) reject("reference_size");
    }
  }
  const signature = hash([id, expires, scope, model, graph, previous?.id, steps]);
  return { ...scope, id, expires, model, signature, graph, steps };
}

export async function projectText(tx: AssetTransaction, run: Run, step: Step) {
  const doc = await loadDocument(tx, run.canvasId);
  const node = doc?.nodes.find(
    (n) => n.type === "llm" && n.parentId === run.frameId && n.id === step.id,
  );
  if (!doc || !node) return;
  const props = node.props as Record<string, string>;
  if (step.state !== "running" && props.runId !== run.id) return;
  node.props = {
    ...props,
    status: step.state,
    runId: run.id,
    ...(step.output ? { output: step.output } : {}),
  };
  doc.revision++;
  await persistDocument(tx, run.canvasId, validateDocument(doc));
}
