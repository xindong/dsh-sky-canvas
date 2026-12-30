import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { FlowModel, Plan, Run, Scope, Step } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, workflowRuns as table } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { maxReferenceBytes } from "../generation/limits.js";
import { compile, hash, reject } from "./compile.js";
import { successfulOutput } from "./node-scope.js";

export function record(tx: Pick<AssetTransaction, "select">, id: string) {
  return tx.select().from(table).where(eq(table.id, id)).get();
}
export async function latest(tx: AssetTransaction, scope: Scope) {
  const match =
    "nodeId" in scope
      ? and(
          sql`json_extract(${table.data}, '$.nodeId') = ${scope.nodeId}`,
          sql`coalesce(json_extract(${table.data}, '$.mode'), 'only') = ${scope.mode ?? "only"}`,
        )
      : "nodeIds" in scope
        ? sql`json_extract(${table.data}, '$.nodeIds') = ${JSON.stringify(scope.nodeIds)}`
        : and(
            eq(table.frameId, scope.frameId),
            sql`json_extract(${table.data}, '$.nodeId') is null`,
            sql`json_extract(${table.data}, '$.nodeIds') is null`,
          );
  return (
    await tx
      .select()
      .from(table)
      .where(and(eq(table.canvasId, scope.canvasId), match))
      .orderBy(desc(table.created), sql`rowid desc`)
      .limit(1)
      .get()
  )?.data;
}
export async function save(tx: AssetTransaction, run: Run) {
  const { id, canvasId, frameId, status, created } = run;
  await tx
    .insert(table)
    .values({
      id,
      canvasId,
      frameId: frameId ?? run.nodeId ?? run.nodeIds?.[0] ?? reject("scope"),
      status,
      created,
      data: run,
    })
    .onConflictDoUpdate({ target: table.id, set: { status, data: run } });
}

export async function isFrameRunning(tx: AssetTransaction, canvasId: string, frameId: string) {
  const row = await tx
    .select({ id: table.id })
    .from(table)
    .where(
      and(eq(table.canvasId, canvasId), eq(table.frameId, frameId), eq(table.status, "running")),
    )
    .get();
  return !!row;
}

async function checkLocks(tx: AssetTransaction, canvasId: string, steps: Step[]) {
  const allocated = new Set(steps.filter((s) => s.state === "pending").map((s) => s.id));
  if (!allocated.size) return;
  const active = await tx
    .select()
    .from(table)
    .where(and(eq(table.canvasId, canvasId), inArray(table.status, ["running", "unknown"])));
  for (const { data: run } of active) {
    if (!run.steps.some((s) => allocated.has(s.id))) continue;
    if (run.status === "unknown") await refreshUnknown(tx, run);
    if (
      run.status === "unknown" &&
      run.steps.some((s) => allocated.has(s.id) && s.state === "unknown")
    )
      reject("unknown");
    if (
      run.status === "running" &&
      run.steps.some((s) => allocated.has(s.id) && ["pending", "running"].includes(s.state))
    )
      reject("running");
  }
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
  const single = "nodeId" in scope;
  const wholeFrame = "frameId" in scope;
  if (wholeFrame) {
    if (previous?.status === "unknown") await refreshUnknown(tx, previous);
    if (previous?.status === "running" || previous?.status === "unknown") reject(previous.status);
  }
  const { doc, frameId, steps, graph } = await compile(tx, scope, model);
  await checkLocks(tx, scope.canvasId, steps);
  const changed = new Set<string>();
  for (const s of steps) {
    if (s.state !== "pending") continue;
    const node = doc.nodes.find((n) => n.id === s.id);
    const props = node?.props as { generationId?: string; status?: string; output?: string };
    if (!["idle", "succeeded", "failed", "cancelled"].includes(props.status ?? "")) reject("busy");
    if (single) continue;
    const previousStep = previous?.steps.find((o) => o.id === s.id);
    const cached = node && (await successfulOutput(tx, scope.canvasId, node))?.step;
    const old = cached?.key === s.key ? cached : previousStep;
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
      if (s.output !== old.output) changed.add(s.id);
    } else {
      if (!old.jobId || old.jobId !== props.generationId || props.status !== "succeeded") continue;
      const job = (await tx.select().from(jobs).where(eq(jobs.id, old.jobId)).get())?.data;
      const primary = node?.assetRefs?.primary?.assetId;
      if (job?.status !== "succeeded" || !primary || !job.assetIds?.includes(primary)) continue;
      s.jobId = job.id;
      s.asset = primary;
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
  return {
    ...scope,
    frameId,
    rerun: !single && scope.rerun,
    id,
    expires,
    model,
    signature,
    graph,
    steps,
  };
}

export async function projectText(tx: AssetTransaction, run: Run, step: Step) {
  const doc = await loadDocument(tx, run.canvasId);
  const parent = step.frameId ?? run.frameId;
  const node = doc?.nodes.find(
    (n) => n.type === "llm" && n.parentId === parent && n.id === step.id,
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
