import { eq } from "drizzle-orm";
import type { BoardDocument } from "pixiboardjs/core";
import {
  createAssetId,
  createCanvasId,
  createConnectionId,
  createNodeId,
} from "../../../shared/board/id.js";
import { assetInputSchema, assetKindSchema } from "../../../shared/schemas/asset.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, canvasDocuments, canvases } from "../../db/schema.js";
import { assetRecord, registerAsset } from "../assets/storage.js";
import { validateDocument } from "../canvases/documents.js";
import { uniqueCanvasName } from "../canvases/unique-name.js";
import { decodeArchive } from "./zip.js";

function invalidParent(): never {
  throw Error("invalid_parent");
}

export async function importArchive(database: CanvasDatabase, bytes: Uint8Array, filename: string) {
  const { manifest, files } = decodeArchive(bytes);
  return database.write(async (tx) => {
    const idMap = new Map<string, string>(),
      records = [];
    for (const [oldId, meta] of Object.entries(manifest.assets)) {
      const declared = manifest.document.assets.find((asset) => asset.id === oldId)?.kind;
      const reference = manifest.document.nodes.find((node) =>
        Object.values(node.assetRefs ?? {}).some((ref) => ref.assetId === oldId),
      )?.type;
      const kind =
        meta.kind ??
        (assetKindSchema.safeParse(declared).success
          ? declared
          : assetKindSchema.safeParse(reference).success
            ? reference
            : "file");
      const input = assetInputSchema.parse({
        ...meta,
        name: meta.name || `${oldId}.bin`,
        mime: meta.mime || "application/octet-stream",
        kind,
      });
      const data = files.get(oldId);
      if (!data) throw new Error("archive_asset_missing");
      const row = await registerAsset(tx, input, data);
      idMap.set(oldId, row.id);
      const original = manifest.document.assets.find((asset) => asset.id === oldId);
      const record = assetRecord(row);
      records.push({
        ...original,
        ...record,
        metadata: { ...original?.metadata, ...record.metadata },
      });
    }
    const usedNodeIds = new Set<string>();
    const nodeIds = new Map(
      manifest.document.nodes.map((node) => {
        const id = createNodeId(node.type, usedNodeIds);
        usedNodeIds.add(id);
        return [node.id, id];
      }),
    );
    // Preserve missing-resource placeholders without accidentally pointing at another local asset.
    for (const node of manifest.document.nodes)
      for (const ref of Object.values(node.assetRefs ?? {}))
        if (!idMap.has(ref.assetId)) {
          const taken = await tx.select({ id: assetItems.id }).from(assetItems).all();
          idMap.set(
            ref.assetId,
            createAssetId(undefined, new Set([...taken.map((row) => row.id), ...idMap.values()])),
          );
        }
    const nodes = manifest.document.nodes.map((node) => ({
      ...node,
      id: nodeIds.get(node.id) ?? node.id,
      ...(node.parentId ? { parentId: nodeIds.get(node.parentId) ?? invalidParent() } : {}),
      ...(node.assetRefs
        ? {
            assetRefs: Object.fromEntries(
              Object.entries(node.assetRefs).map(([slot, ref]) => [
                slot,
                { ...ref, assetId: idMap.get(ref.assetId) ?? ref.assetId },
              ]),
            ),
          }
        : {}),
    }));
    for (const node of nodes) {
      if (
        !node.parentId ||
        !node.props ||
        typeof node.props !== "object" ||
        Array.isArray(node.props)
      )
        continue;
      const props = node.props;
      const meta = props.outputMeta;
      if (meta && typeof meta === "object" && !Array.isArray(meta))
        props.outputMeta = Object.fromEntries(
          Object.entries(meta).flatMap(([key, value]) => {
            const mapped = idMap.get(key);
            return mapped ? [[mapped, value]] : [];
          }),
        );
      if (node.type === "processing" || node.type === "llm") {
        delete props.generationId;
        delete props.runId;
        props.status = "idle";
      }
    }
    const metadata = structuredClone(manifest.document.metadata ?? {});
    if (Array.isArray(metadata.connections))
      metadata.connections = metadata.connections.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("invalid_connection");
        const source = typeof value.source === "string" ? nodeIds.get(value.source) : undefined;
        const target = typeof value.target === "string" ? nodeIds.get(value.target) : undefined;
        if (!source || !target) throw new Error("invalid_connection_endpoints");
        return { ...value, id: createConnectionId(source, target), source, target };
      });
    const document: BoardDocument = validateDocument({
      schemaVersion: 1,
      revision: 0,
      nodes,
      assets: records,
      metadata,
      ...(manifest.document.viewport ? { viewport: manifest.document.viewport } : {}),
    });
    const taken = await tx.select({ id: canvases.id, name: canvases.name }).from(canvases).all();
    const requested =
      manifest.canvasName?.trim() ||
      filename.replace(/(\.skycanvas)?\.zip$/i, "").trim() ||
      "导入的画布";
    const name = uniqueCanvasName(
      requested,
      taken.map((row) => row.name),
    );
    const id = createCanvasId(new Set(taken.map((row) => row.id))),
      now = new Date().toISOString();
    await tx
      .insert(canvases)
      .values({ id, name, nameKey: name.toLocaleLowerCase(), createdAt: now, updatedAt: now });
    await tx
      .insert(canvasDocuments)
      .values({ canvasId: id, revision: document.revision, document });
    const item = await tx
      .select({
        id: canvases.id,
        name: canvases.name,
        createdAt: canvases.createdAt,
        updatedAt: canvases.updatedAt,
      })
      .from(canvases)
      .where(eq(canvases.id, id))
      .get();
    return { item, canvasName: name, nodeCount: nodes.length, assetCount: records.length };
  });
}
