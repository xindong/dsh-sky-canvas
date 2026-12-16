import { createBoardCore } from "pixiboardjs/core";
import { createBoardIdFactory, createNodeId } from "../../../shared/board/id.js";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import { capability, type Input, type Job } from "../../../shared/schemas/generation.js";
import { sniffImage } from "../assets/sniff.js";
import { type AssetTransaction, assetRecord, readAsset, registerAsset } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import type { Reference } from "./drivers.js";

export async function prepare(tx: AssetTransaction, input: Input) {
  const doc = await loadDocument(tx, input.canvasId);
  if (!doc) throw Error("canvas");
  const refs: Reference[] = [];
  let total = 0;
  const sources = [];
  for (const id of input.sources) {
    const node = doc.nodes.find((n) => n.id === id);
    const ref = node?.assetRefs?.primary?.assetId;
    if (node?.type !== "image" || !ref) throw Error("reference");
    const asset = await readAsset(tx, ref);
    if (asset?.row.kind !== "image" || total + asset.row.size > 32 * 1024 * 1024)
      throw Error("asset");
    total += asset.row.size;
    const bytes = Buffer.from(asset.bytes);
    const mime = sniffImage(bytes)?.mime;
    if (!mime || !["image/png", "image/webp", "image/jpeg"].includes(mime)) throw Error("format");
    refs.push({ mime, bytes });
    sources.push(node);
  }
  const nodeId = createNodeId("processing", new Set(doc.nodes.map((n) => n.id)));
  const job: Job = { ...input, created: Date.now(), nodeId, status: "submitting" };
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
    name: job.model,
    x,
    y,
    width: 320,
    height: 240,
    rotation: 0,
    zIndex: doc.nodes.length,
    typeVersion: 1,
    props: { generationId: job.id, status: job.status },
  });
  const core = createBoardCore({
    nodeTypes: createNodeTypeRegistry(),
    document: doc,
    idFactory: createBoardIdFactory(),
  });
  for (const source of sources) core.connections.create({ source: source.id, target: nodeId });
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
      name: j.model + "-" + j.id.slice(0, 8) + "." + ext,
      kind,
      mime,
      width: info?.width,
      height: info?.height,
    },
    bytes,
  );
}

export async function project(tx: AssetTransaction, j: Job, bytes?: Buffer) {
  const asset = bytes ? await archive(tx, j, bytes) : undefined;
  if (asset) j.assetId = asset.id;
  const doc = await loadDocument(tx, j.canvasId);
  const node = doc?.nodes.find((n) => n.id === j.nodeId && n.type === "processing");
  if (!doc || !node || (node.props as { generationId?: string })?.generationId !== j.id) return;
  node.props = { generationId: j.id, status: j.status };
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
