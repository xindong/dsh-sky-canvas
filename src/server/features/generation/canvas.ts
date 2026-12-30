import { createBoardCore } from "pixiboardjs/core";
import { createBoardIdFactory, createNodeId } from "../../../shared/board/id.js";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import { capability, type GenerationInput, type Job } from "../../../shared/schemas/generation.js";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import { sniffImage } from "../assets/sniff.js";
import { type AssetTransaction, assetRecord, readAsset, registerAsset } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { isNodeLocked } from "../workflows/locks.js";
import type { Reference } from "./drivers.js";
import { checkStep, type FlowStep, updateStep } from "./flow.js";

import { maxReferenceBytes } from "./limits.js";

/** The panel's saved input survives status changes so a failed node can be edited and retried. */
const withDraft = (props: Record<string, string>, draft?: unknown) =>
  (draft ? { ...props, draft } : props) as Record<string, string>;

export async function prepare(
  tx: AssetTransaction,
  input: GenerationInput,
  flow?: FlowStep,
  provider?: unknown,
) {
  const doc = input.canvasId ? await loadDocument(tx, input.canvasId) : undefined;
  if (input.canvasId && !doc) throw Error("canvas");
  if (flow) await checkStep(tx, doc, input, flow, provider);
  else if (input.canvasId && input.nodeId && (await isNodeLocked(tx, input.canvasId, input.nodeId)))
    throw Error("running");
  const refs: Reference[] = [];
  let total = 0;
  const sources = [];
  const job: Job = { ...input, created: Date.now(), status: "submitting", referenceIds: [] };
  if (flow) job.flow = flow;
  for (const [index, id] of input.sources.entries()) {
    const node = doc?.nodes.find((n) => n.id === id);
    const ref = flow ? flow.assets[index] : doc ? node?.assetRefs?.primary?.assetId : id;
    if (!ref || (doc && !flow && (node?.type !== "image" || node.parentId)))
      throw Error("reference");
    job.referenceIds?.push(ref);
    const asset = await readAsset(tx, ref);
    if (asset?.row.kind !== "image" || total + asset.row.size > maxReferenceBytes)
      throw Error("asset");
    total += asset.row.size;
    const bytes = Buffer.from(asset.bytes);
    const mime = sniffImage(bytes)?.mime;
    if (!mime || !["image/png", "image/webp", "image/jpeg"].includes(mime)) throw Error("format");
    refs.push({ mime, bytes });
    if (node) sources.push(node);
  }
  if (!doc || !input.canvasId) return { job, refs };
  const draft = input.nodeId ? doc.nodes.find((n) => n.id === input.nodeId) : undefined;
  const state = draft?.props as { status?: string; draft?: unknown } | undefined;
  if (
    input.nodeId &&
    (draft?.type !== "processing" ||
      (!flow && draft.parentId) ||
      !["idle", "failed", "cancelled", ...(flow ? ["succeeded"] : [])].includes(
        state?.status ?? "",
      ))
  )
    throw Error("node");
  const nodeId = draft?.id ?? createNodeId("processing", new Set(doc.nodes.map((n) => n.id)));
  job.nodeId = nodeId;
  const props = { generationId: job.id, status: job.status, label: job.model };
  if (draft && flow) updateStep(draft, job, []);
  else if (draft) draft.props = withDraft(props, state?.draft);
  else {
    const x = input.at
      ? input.at.x - 160
      : sources.length
        ? Math.max(...sources.map((n) => n.x + n.width)) + 120
        : 80;
    let y = input.at ? input.at.y - 120 : (sources[0]?.y ?? 80);
    for (const n of [...doc.nodes].sort((a, b) => a.y - b.y)) {
      if (x < n.x + n.width + 32 && x + 352 > n.x && y < n.y + n.height + 48 && y + 288 > n.y)
        y = n.y + n.height + 48;
    }
    doc.nodes.push({
      id: nodeId,
      type: "processing",
      name: modelLabel(job.model),
      x,
      y,
      width: 320,
      height: 240,
      rotation: 0,
      zIndex: doc.nodes.length,
      typeVersion: 1,
      props: withDraft(props),
    });
  }
  const core = createBoardCore({
    nodeTypes: createNodeTypeRegistry(),
    document: doc,
    idFactory: createBoardIdFactory(),
  });
  const linked = new Set(
    core.connections
      .list()
      .filter((c) => c.target === nodeId)
      .map((c) => c.source),
  );
  if (!flow)
    for (const source of sources)
      if (!linked.has(source.id)) core.connections.create({ source: source.id, target: nodeId });
  const next = core.document.toJSON();
  next.revision = doc.revision + 1;
  await persistDocument(tx, input.canvasId, next);
  return { job, refs };
}

async function archive(tx: AssetTransaction, j: Job, bytes: Buffer) {
  const { kind } = capability(j.model);
  const info = kind === "image" ? sniffImage(bytes) : undefined;
  if (kind === "image" && !info) throw Error("image");
  if (kind === "video" && bytes.toString("ascii", 4, 8) !== "ftyp") throw Error("video");
  if (
    kind === "audio" &&
    bytes.toString("ascii", 0, 3) !== "ID3" &&
    !(bytes[0] === 255 && (bytes[1] & 224) === 224)
  )
    throw Error("audio");
  const mime = info?.mime ?? (kind === "video" ? "video/mp4" : "audio/mpeg");
  const ext = kind === "audio" ? "mp3" : mime.split("/")[1];
  return registerAsset(
    tx,
    {
      name: modelLabel(j.model) + " " + j.id.slice(0, 8) + "." + ext,
      kind,
      mime,
      width: info?.width,
      height: info?.height,
    },
    bytes,
  );
}

export async function project(tx: AssetTransaction, j: Job, bytes?: Buffer | Buffer[]) {
  const results = [];
  for (const data of Array.isArray(bytes) ? bytes : bytes ? [bytes] : [])
    results.push(await archive(tx, j, data));
  const asset = results[0];
  if (j.flow && asset) j.assetIds = results.map((a) => a.id);
  if (asset) j.assetId = asset.id;
  if (!j.canvasId) return;
  const doc = await loadDocument(tx, j.canvasId);
  const node = doc?.nodes.find((n) => n.id === j.nodeId && n.type === "processing");
  if (!doc || !node || (node.props as { generationId?: string })?.generationId !== j.id) return;
  if (j.flow) {
    if (node.parentId !== j.flow.frameId) return;
    for (const row of results) doc.assets.push(assetRecord(row));
    updateStep(node, j, results);
    doc.revision++;
    await persistDocument(tx, j.canvasId, validateDocument(doc));
    return;
  }
  const previous = node.props as { draft?: unknown };
  node.props = withDraft({ generationId: j.id, status: j.status, label: j.model }, previous.draft);
  if (asset) {
    doc.assets.push(assetRecord(asset));
    const width = asset.width ?? 320,
      height = asset.height ?? (asset.kind === "audio" ? 60 : 180);
    const scale = Math.min(320 / width, 300 / height);
    Object.assign(node, {
      type: asset.kind,
      name: asset.name,
      width: width * scale,
      height: height * scale,
      fit: "contain",
      assetRefs: { primary: { assetId: asset.id, variant: "original" } },
      props: { generationId: j.id, name: asset.name, mimeType: asset.mime, size: asset.size },
    });
  }
  doc.revision++;
  await persistDocument(tx, j.canvasId, validateDocument(doc));
}
