import { and, eq, inArray } from "drizzle-orm";
import type { Run, Step } from "../../../shared/schemas/workflow.js";
import { jobs, workflowRuns as table } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { reject } from "./compile.js";

async function persistResolved(tx: AssetTransaction, run: Run) {
  await tx.update(table).set({ status: run.status, data: run }).where(eq(table.id, run.id));
}

// A manual vendor lookup or download retry may resolve an uncertain step.
// Reconcile the recorded identity only. Never submit or resume downstream work here.
export async function refreshUnknown(tx: AssetTransaction, run: Run) {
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
  await persistResolved(tx, run);
}

export async function runningFrames(tx: AssetTransaction, canvasId: string) {
  const rows = await tx
    .select({ frameId: table.frameId, data: table.data })
    .from(table)
    .where(and(eq(table.canvasId, canvasId), eq(table.status, "running")));
  const frames = new Set<string>();
  for (const { data: run } of rows) {
    if (run.frameId) frames.add(run.frameId);
    for (const step of run.steps) if (step.frameId) frames.add(step.frameId);
  }
  return frames;
}

export async function isFrameRunning(tx: AssetTransaction, canvasId: string, frameId: string) {
  return (await runningFrames(tx, canvasId)).has(frameId);
}

export function lockedNodes(run: Run) {
  const ids = new Set<string>();
  if (run.status === "unknown") {
    for (const s of run.steps) if (s.state === "unknown") ids.add(s.id);
    return ids;
  }
  if (run.status !== "running") return ids;
  for (const s of run.steps) {
    if (!["pending", "running"].includes(s.state)) continue;
    ids.add(s.id);
    for (const dep of s.inputs) ids.add(dep);
  }
  return ids;
}

export async function checkLocks(tx: AssetTransaction, canvasId: string, steps: Step[]) {
  const allocated = new Set(steps.filter((s) => s.state === "pending").map((s) => s.id));
  if (!allocated.size) return;
  const active = await tx
    .select()
    .from(table)
    .where(and(eq(table.canvasId, canvasId), inArray(table.status, ["running", "unknown"])));
  for (const { data: run } of active) {
    if (run.status === "unknown") await refreshUnknown(tx, run);
    const locked = lockedNodes(run);
    if (![...allocated].some((id) => locked.has(id))) continue;
    if (run.status === "unknown") reject("unknown");
    if (run.status === "running") reject("running");
  }
}

export async function isNodeLocked(tx: AssetTransaction, canvasId: string, nodeId: string) {
  const active = await tx
    .select()
    .from(table)
    .where(and(eq(table.canvasId, canvasId), inArray(table.status, ["running", "unknown"])));
  for (const { data: run } of active) {
    if (run.status === "unknown") await refreshUnknown(tx, run);
    if (lockedNodes(run).has(nodeId)) return true;
  }
  return false;
}
