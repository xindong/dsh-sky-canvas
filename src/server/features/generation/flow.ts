import { eq } from "drizzle-orm";
import type { BoardDocument, JsonValue } from "pixiboardjs/core";
import { scopeLinks } from "../../../shared/board/flow-links.js";
import type { GenerationInput, Job } from "../../../shared/schemas/generation.js";
import { jobs } from "../../db/schema.js";
import type { AssetRow, AssetTransaction } from "../assets/storage.js";
import { hash } from "../workflows/compile.js";
import { record } from "../workflows/store.js";

type Node = BoardDocument["nodes"][number];
export type FlowStep = NonNullable<Job["flow"]>;

// The scheduler pins inputs at confirmation. Never trust a client-edited status or asset slot.
export async function checkStep(
  tx: AssetTransaction,
  doc: BoardDocument | null | undefined,
  input: GenerationInput,
  step: FlowStep,
  provider?: unknown,
) {
  if (step.connection) {
    const run = (await record(tx, step.runId))?.data;
    const matched = run?.steps.find(
      (s) => s.id === input.nodeId && s.jobId === input.id && s.state === "running",
    );
    if (
      run?.status !== "running" ||
      run.canvasId !== input.canvasId ||
      !matched ||
      (matched.frameId ?? run.frameId) !== step.frameId ||
      hash(provider) !== step.connection
    )
      throw Error("flow_changed");
  }
  const target = doc?.nodes.find((n) => n.id === input.nodeId);
  if (
    !doc ||
    !target ||
    target.type !== "processing" ||
    target.parentId !== step.frameId ||
    input.sources.length !== step.assets.length
  )
    throw Error("flow_target");
  const incoming = new Set(
    scopeLinks(doc, step.frameId)
      .filter((e) => e.target === target.id)
      .map((e) => e.source),
  );
  for (const [index, id] of input.sources.entries()) {
    const n = doc.nodes.find((n) => n.id === id);
    const primary = n?.assetRefs?.primary?.assetId;
    if (
      !n ||
      !incoming.has(id) ||
      n.parentId !== step.frameId ||
      !primary ||
      primary !== step.assets[index]
    )
      throw Error("flow_source");
    if (n.type === "image") continue;
    const props = n.props as { generationId?: string; status?: string };
    if (
      n.type !== "processing" ||
      props.status !== "succeeded" ||
      typeof props.generationId !== "string"
    )
      throw Error("flow_source");
    const row = await tx.select().from(jobs).where(eq(jobs.id, props.generationId)).get();
    const job = row?.data;
    if (
      job?.status !== "succeeded" ||
      job.canvasId !== input.canvasId ||
      job.nodeId !== id ||
      job.flow?.frameId !== step.frameId ||
      !job.assetIds?.includes(primary)
    )
      throw Error("flow_result");
  }
}

export function updateStep(node: Node, job: Job, results: AssetRow[]) {
  const props = {
    ...(node.props as Record<string, JsonValue>),
    generationId: job.id,
    status: job.status,
    label: job.model,
    runId: job.flow?.runId ?? "",
    message: job.error ?? "",
  };
  node.props = props;
  if (!results.length) return;
  const refs: NonNullable<Node["assetRefs"]> = {};
  for (const [index, asset] of results.entries())
    refs["output:" + index] = { assetId: asset.id, variant: "original" };
  refs.primary = refs["output:0"];
  refs.preview = { assetId: results[0].id, variant: "preview" };
  node.assetRefs = refs;
  const primary = results[0];
  node.props = {
    ...props,
    name: primary.name,
    mimeType: primary.mime,
    size: primary.size,
    ...(primary.width && primary.height
      ? { intrinsicWidth: primary.width, intrinsicHeight: primary.height }
      : {}),
    outputCount: results.length,
    outputMeta: Object.fromEntries(
      results.map((a) => [
        a.id,
        {
          kind: a.kind,
          name: a.name,
          mimeType: a.mime,
          size: a.size,
          ...(a.width && a.height ? { width: a.width, height: a.height } : {}),
        },
      ]),
    ),
  };
}

export function checkPrior(job: Job, input: GenerationInput, flow: FlowStep) {
  if (
    job.flow?.runId !== flow.runId ||
    job.flow.frameId !== flow.frameId ||
    job.nodeId !== input.nodeId ||
    job.canvasId !== input.canvasId
  )
    throw Error("job_conflict");
}

/** Download the recorded set without submitting a new job, sharing one timeout and byte limit. */
export async function readOutputs(
  value: string,
  get: (url: string, signal: AbortSignal) => Promise<Buffer>,
  signal: AbortSignal,
  flow: boolean,
) {
  if (!flow || !value.startsWith("[")) return get(value, signal);
  const urls: string[] = JSON.parse(value);
  const buffers: Buffer[] = [];
  let total = 0;
  for (const url of urls) {
    signal.throwIfAborted();
    const data = await get(url, signal);
    total += data.length;
    if (total > 128 * 1024 * 1024) throw Error("flow_outputs_too_large");
    buffers.push(data);
  }
  return buffers;
}
