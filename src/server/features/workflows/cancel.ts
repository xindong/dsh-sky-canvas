import { eq } from "drizzle-orm";
import { active, type Job } from "../../../shared/schemas/generation.js";
import { jobs } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import { project } from "../generation/canvas.js";
import { record } from "./store.js";

export async function cancelStep(tx: AssetTransaction, runId: string, id: string) {
  const job = (await tx.select().from(jobs).where(eq(jobs.id, id)).get())?.data;
  if (!job || job.flow?.runId !== runId || !active(job)) return;
  const data: Job = { ...job, status: "cancelled" };
  await project(tx, data);
  await tx.update(jobs).set({ data, download: null }).where(eq(jobs.id, id));
  return id;
}

// Repair older interrupted cancellations before any remote poll or download.
export async function repairCancellation(tx: AssetTransaction, job: Job) {
  const runId = job.flow?.runId;
  if (runId && (await record(tx, runId))?.status === "cancelled") {
    await cancelStep(tx, runId, job.id);
    return true;
  }
  return false;
}
