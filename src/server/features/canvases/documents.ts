import { eq } from "drizzle-orm";
import { type BoardDocument, createBoardCore } from "pixiboardjs/core";
import { frameLinks } from "../../../shared/board/flow-links.js";
import { createNodeId } from "../../../shared/board/id.js";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, canvasDocuments, canvases, canvasImages } from "../../db/schema.js";

type Transaction = Parameters<Parameters<CanvasDatabase["write"]>[0]>[0];
type Image = typeof canvasImages.$inferSelect;

export function imageNode(image: Image, size = image.bytes.byteLength, nodeId = image.id) {
  return {
    id: nodeId,
    type: "image",
    typeVersion: 1,
    name: image.name,
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height,
    rotation: 0,
    zIndex: 0,
    fit: "contain" as const,
    assetRefs: { primary: { assetId: image.id, variant: "original" as const } },
    props: {
      name: image.name,
      mimeType: image.mime,
      size,
      ...(nodeId !== image.id ? { imageRecordId: image.id } : {}),
    },
  };
}

export function imageAsset(image: Image) {
  return {
    id: image.id,
    kind: "image",
    name: image.name,
    url: `/sky-canvas/api/images/${image.id}/content`,
    metadata: { mimeType: image.mime, width: image.width, height: image.height },
  };
}

/** Lazy adoption preserves existing image IDs, bytes and coordinates. */
export async function loadDocument(tx: Transaction, canvasId: string) {
  const canvas = await tx.select().from(canvases).where(eq(canvases.id, canvasId)).get();
  if (!canvas) return null;
  const row = await tx
    .select()
    .from(canvasDocuments)
    .where(eq(canvasDocuments.canvasId, canvasId))
    .get();
  if (row) return row.document;
  const images = await tx
    .select()
    .from(canvasImages)
    .where(eq(canvasImages.canvasId, canvasId))
    .all();
  const nodes = [];
  for (const image of images) {
    const asset = await tx
      .select({ size: assetItems.size })
      .from(assetItems)
      .where(eq(assetItems.id, image.id))
      .get();
    nodes.push(imageNode(image, asset?.size ?? image.bytes.byteLength));
  }
  const document: BoardDocument = {
    schemaVersion: 1,
    revision: 0,
    nodes,
    assets: images.map(imageAsset),
  };
  await tx.insert(canvasDocuments).values({ canvasId, revision: 0, document });
  return document;
}

export function validateDocument(document: BoardDocument) {
  frameLinks(document);
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry(), document });
  return core.document.toJSON();
}

export async function persistDocument(tx: Transaction, canvasId: string, document: BoardDocument) {
  await tx
    .update(canvasDocuments)
    .set({ document, revision: document.revision })
    .where(eq(canvasDocuments.canvasId, canvasId));
  await tx
    .update(canvases)
    .set({ updatedAt: new Date().toISOString() })
    .where(eq(canvases.id, canvasId));
}

/** Keep the original import API coherent until its UI is replaced by the SDK surface. */
export async function syncImageDocument(tx: Transaction, image: Image, insert: boolean) {
  const doc = await loadDocument(tx, image.canvasId);
  if (!doc) return;
  const existing = doc.nodes.find(
    (node) =>
      node.id === image.id ||
      (node.props &&
        typeof node.props === "object" &&
        !Array.isArray(node.props) &&
        node.props.imageRecordId === image.id),
  );
  if (existing)
    Object.assign(existing, { x: image.x, y: image.y, width: image.width, height: image.height });
  else if (insert)
    doc.nodes.push(
      imageNode(
        image,
        image.bytes.byteLength,
        createNodeId("image", new Set(doc.nodes.map((node) => node.id))),
      ),
    );
  if (insert && !doc.assets.some((asset) => asset.id === image.id))
    doc.assets.push(imageAsset(image));
  doc.revision++;
  await persistDocument(tx, image.canvasId, doc);
}
