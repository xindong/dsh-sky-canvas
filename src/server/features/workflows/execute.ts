import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { composeStepPrompt } from "../../../shared/playbooks/step-prompt.js";
import type { PlaybookRecord } from "../../../shared/playbooks/types.js";
import { active, type Job } from "../../../shared/schemas/generation.js";
import type { FlowModel, Run, Step } from "../../../shared/schemas/workflow.js";
import { jobs } from "../../db/schema.js";
import type { AssetTransaction } from "../assets/storage.js";
import type { Generation } from "../generation/service.js";
import { compile, reject } from "./compile.js";
import { resolveStepPlaybooks } from "./step-playbooks.js";
import { projectText, record, save } from "./store.js";

export type Language = {
  current: (canvasId: string, sessionId?: string) => FlowModel | undefined;
  complete: (model: FlowModel, prompt: string, signal: AbortSignal) => Promise<string>;
};

function reconcile(step: Step, job?: Job) {
  if (!job || job.id !== step.jobId || job.nodeId !== step.id) step.state = "unknown";
  else if (active(job)) return;
  else if (job.status === "succeeded" && job.assetId) {
    step.state = "succeeded";
    step.asset = job.assetId;
  } else
    step.state = job.status === "failed" || job.status === "cancelled" ? job.status : "unknown";
}
function settle(run: Run) {
  if (run.steps.some((s) => s.state === "unknown")) run.status = "unknown";
  else if (run.steps.some((s) => ["failed", "blocked", "cancelled"].includes(s.state)))
    run.status = "failed";
  else run.status = "succeeded";
}
export async function next(tx: AssetTransaction, id: string) {
  const run = (await record(tx, id))?.data;
  if (run?.status !== "running") return;
  for (const step of run.steps) {
    if (step.state === "running") {
      // Only a previously persisted provider job may be followed after process loss.
      if (step.type === "llm") {
        step.state = "unknown";
        await projectText(tx, run, step);
      } else {
        const job = step.jobId
          ? (await tx.select().from(jobs).where(eq(jobs.id, step.jobId)).get())?.data
          : undefined;
        reconcile(step, job?.flow?.runId === id ? job : undefined);
        if (step.state === "running")
          return { run, step, resume: true, playbooks: [] as PlaybookRecord[] };
      }
    }
    if (step.state !== "pending") continue;
    const blocked = step.inputs.some(
      (key) =>
        !["cached", "succeeded", "input"].includes(
          run.steps.find((s) => s.id === key)?.state ?? "",
        ),
    );
    if (blocked) {
      step.state = "blocked";
      continue;
    }
    const current = await compile(
      tx,
      run,
      run.model,
      run.nodeId || run.nodeIds ? run.steps : undefined,
    );
    if (!current.graphs.includes(run.graph)) reject("stale");
    const playbooks = step.playbookIds?.length
      ? await resolveStepPlaybooks(tx, step.playbookIds)
      : [];
    step.state = "running";
    if (step.type === "processing") step.jobId = randomUUID();
    else await projectText(tx, run, step);
    await save(tx, run);
    return { run, step, resume: false, playbooks };
  }
  settle(run);
  await save(tx, run);
}

export async function execute(
  generation: Generation,
  language: Language,
  work: NonNullable<Awaited<ReturnType<typeof next>>>,
  signal: AbortSignal,
) {
  const { run, step, resume, playbooks } = work;
  const parents = step.inputs.flatMap((i) => run.steps.find((p) => p.id === i) ?? []);
  const rawText = [...parents.map((p) => p.output), step.prompt].filter(Boolean).join("\n\n");
  const text = composeStepPrompt(
    playbooks,
    rawText,
    step.type === "llm" && step.format === "json" ? 7850 : 7900,
  );
  const images = parents.filter((p) => p.asset);
  signal.throwIfAborted();
  if (step.type === "llm" && run.model) {
    const prompt = step.format === "json" ? text + "\nReturn only valid JSON." : text;
    const output = await language.complete(
      run.model,
      prompt,
      AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    );
    if (!output.trim() || output.length > 8000) reject("output");
    if (step.format === "json") JSON.parse(output);
    step.output = output;
    step.state = "succeeded";
    return;
  }
  if (!step.jobId || !step.generation) reject("job");
  const { model, params, providerId, connection } = step.generation;
  if (!resume)
    await generation.start(
      {
        id: step.jobId,
        canvasId: run.canvasId,
        nodeId: step.id,
        model,
        params,
        providerId,
        prompt: text,
        sources: images.map((p) => p.id),
      },
      undefined,
      {
        runId: run.id,
        frameId: step.frameId ?? run.frameId,
        assets: images.map((p) => p.asset ?? ""),
        connection,
        model: run.model ?? null,
      },
    );
  while (true) {
    const job = await generation.wait(step.jobId, signal);
    if (job && active(job)) continue;
    reconcile(step, job?.flow?.runId === run.id ? job : undefined);
    return;
  }
}
