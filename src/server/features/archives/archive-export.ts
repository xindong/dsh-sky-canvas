import { eq } from "drizzle-orm";
import { strToU8 } from "fflate";
import {
  type ArchiveManifest,
  archiveManifestSchema,
} from "../../../shared/schemas/archive.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { readAsset } from "../assets/storage.js";
import { loadDocument } from "../canvases/documents.js";
import { archiveExtension, encodeArchive } from "./zip.js";

export async function exportArchive(database: CanvasDatabase, canvasId: string) {
  const snapshot = await database.write(async (tx) => {
    const canvas = await tx.select().from(canvases).where(eq(canvases.id, canvasId)).get();
    const document = canvas && (await loadDocument(tx, canvasId));
    if (!canvas || !document) return null;
    const ids = new Set(
      document.nodes.flatMap((node) =>
        Object.values(node.assetRefs ?? {}).map((ref) => ref.assetId),
      ),
    );
    const assets: ArchiveManifest["assets"] = Object.create(null);
    const entries: Record<string, Uint8Array> = Object.create(null);
    let missingAssets = 0;
    for (const id of ids) {
      const item = await readAsset(tx, id);
      if (!item) {
        missingAssets++;
        continue;
      }
      const { row, bytes } = item;
      const file = `assets/${Object.keys(assets).length}.${archiveExtension(row.mime, row.kind)}`;
      entries[file] = new Uint8Array(bytes);
      assets[id] = {
        file,
        name: row.name,
        mime: row.mime,
        kind: row.kind as NonNullable<ArchiveManifest["assets"][string]["kind"]>,
        bytes: row.size,
        ...(row.width ? { width: row.width } : {}),
        ...(row.height ? { height: row.height } : {}),
        ...(row.duration !== null ? { duration: row.duration } : {}),
      };
    }
    const manifest = archiveManifestSchema.parse({
      format: "sky-canvas-archive",
      version: 1,
      exportedAt: new Date().toISOString(),
      canvasName: canvas.name,
      document: {
        nodes: document.nodes,
        assets: document.assets,
        metadata: document.metadata,
        viewport: document.viewport,
      },
      assets,
    });
    entries["canvas.json"] = strToU8(JSON.stringify(manifest, null, 2));
    return { name: canvas.name, entries, missingAssets };
  });
  if (!snapshot) return null;
  return {
    name: snapshot.name,
    missingAssets: snapshot.missingAssets,
    bytes: encodeArchive(snapshot.entries),
  };
}
