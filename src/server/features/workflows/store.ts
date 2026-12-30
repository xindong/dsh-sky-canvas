import { and, desc, eq, sql } from "drizzle-orm";
import type { FlowModel, Plan, Run, Scope, Step } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, workflowRuns as table } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { maxReferenceBytes } from "../generation/limits.js";
import { compile, hash, reject } from "./compile.js";
import { checkLocks, isFrameRunning, refreshUnknown } from "./locks.js";
import { successfulOutput } from "./node-scope.js";

export { isFrameRunning };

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
  for (const s of steps) {
    if (s.state !== "pending") continue;
    const node = doc.nodes.find((n) => n.id === s.id);
    const props = node?.props as { generationId?: string; status?: string; output?: string };
    if (!["idle", "succeeded", "failed", "cancelled"].includes(props.status ?? "")) reject("busy");
    if (single) continue;
    const previousStep = previous?.steps.find((o) => o.id === s.id);
    const saved = node ? await successfulOutput(tx, scope.canvasId, node) : undefined;
    const useSaved = saved?.step.key === s.key;
    const old = useSaved ? saved.step : previousStep;
    const usedSteps = useSaved ? saved.runSteps : previous?.steps;
    const inputsMatch = s.inputs.every((i) => {
      const current = steps.find((v) => v.id === i);
      const used = usedSteps?.find((v) => v.id === i);
      return (
        current &&
        current.state !== "pending" &&
        used &&
        (current.output ?? "") === (used.output ?? "") &&
        (current.asset ?? "") === (used.asset ?? "")
      );
    });
    if (
      scope.rerun ||
      old?.key !== s.key ||
      !["succeeded", "cached"].includes(old.state) ||
      !inputsMatch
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
