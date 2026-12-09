import type { BoardDocument, BoardNode } from "pixiboardjs/core";
import { createNodeId } from "../../../shared/board/id.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { type AssetRow, type AssetTransaction, assetRecord } from "./storage.js";

export async function placeAsset(
  tx: AssetTransaction,
  canvasId: string,
  asset: AssetRow,
  at: { x?: number; y?: number } = {},
  nodeId?: string,
) {
  const document = await loadDocument(tx, canvasId);
  if (!document) return null;
  const paged = ["markdown", "text-file"].includes(asset.kind) || asset.mime === "application/pdf";
  const width =
    asset.width ??
    (paged ? 640 : asset.kind === "audio" ? 640 : asset.kind === "html" ? 1024 : 360);
  const height =
    asset.height ??
    (paged ? 905 : asset.kind === "audio" ? 120 : asset.kind === "html" ? 768 : 240);
  const ratio = Math.min(1, 360 / width, 300 / height);
  const node: BoardNode = {
    id: nodeId ?? createNodeId(asset.kind, new Set(document.nodes.map((node) => node.id))),
    type: asset.kind,
    typeVersion: 1,
    name: asset.name,
    x: at.x ?? 80,
    y:
      at.y ??
      Math.min(
        10_000_000,
        document.nodes.reduce((bottom, node) => Math.max(bottom, node.y + node.height + 32), 80),
      ),
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    rotation: 0,
    zIndex: document.nodes.reduce((z, node) => Math.max(z, node.zIndex + 1), 0),
    fit: "contain",
    assetRefs: { primary: { assetId: asset.id, variant: "original" } },
    props: { name: asset.name, mimeType: asset.mime, size: asset.size },
  };
  document.nodes.push(node);
  if (!document.assets.some((item) => item.id === asset.id))
    document.assets.push(assetRecord(asset));
  document.revision++;
  const saved: BoardDocument = validateDocument(document);
  await persistDocument(tx, canvasId, saved);
  return node;
}
