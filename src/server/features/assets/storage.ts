import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { eq, notExists } from "drizzle-orm";
import type { AssetRecord } from "pixiboardjs/core";
import type { z } from "zod";
import { createAssetId } from "../../../shared/board/id.js";
import type { assetInputSchema } from "../../../shared/schemas/asset.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, assetObjects } from "../../db/schema.js";

export type AssetTransaction = Parameters<Parameters<CanvasDatabase["write"]>[0]>[0];
export type AssetRow = typeof assetItems.$inferSelect;
export type AssetInput = z.infer<typeof assetInputSchema>;
export async function registerAsset(
  tx: AssetTransaction,
  input: AssetInput,
  data: Uint8Array,
  identity?: { id: string; createdAt: string },
) {
  const hash = createHash("sha256").update(data).digest("hex");
  await tx
    .insert(assetObjects)
    .values({ hash, bytes: Buffer.from(data) })
    .onConflictDoNothing();
  const taken = identity ? [] : await tx.select({ id: assetItems.id }).from(assetItems).all();
  const row = {
    ...input,
    id: identity?.id ?? createAssetId(input.kind, new Set(taken.map((item) => item.id))),
    objectHash: hash,
    size: data.byteLength,
    createdAt: identity?.createdAt ?? new Date().toISOString(),
  };
  const [saved] = await tx.insert(assetItems).values(row).returning();
  return saved;
}
export function assetRecord(row: AssetRow): AssetRecord {
  return {
    id: row.id,
    kind: row.kind,
    metadata: {
      name: row.name,
      contentHash: row.objectHash,
      mimeType: row.mime,
      bytes: row.size,
      ...(row.width ? { width: row.width } : {}),
      ...(row.height ? { height: row.height } : {}),
      ...(row.duration !== null ? { duration: row.duration } : {}),
    },
  };
}
export function assetMetadata(row: AssetRow) {
  return {
    assetId: row.id,
    kind: row.kind,
    name: row.name,
    mime: row.mime,
    bytes: row.size,
    width: row.width,
    height: row.height,
    duration: row.duration,
    createdAt: row.createdAt,
    url: `/sky-canvas/api/assets/${encodeURIComponent(row.id)}/content`,
  };
}
export async function readAsset(tx: AssetTransaction, id: string) {
  return tx
    .select({ row: assetItems, bytes: assetObjects.bytes })
    .from(assetItems)
    .innerJoin(assetObjects, eq(assetObjects.hash, assetItems.objectHash))
    .where(eq(assetItems.id, id))
    .get();
}
export async function collectObjects(tx: AssetTransaction) {
  await tx
    .delete(assetObjects)
    .where(
      notExists(
        tx
          .select({ id: assetItems.id })
          .from(assetItems)
          .where(eq(assetItems.objectHash, assetObjects.hash)),
      ),
    );
}
