import { eq } from "drizzle-orm";
import { registerAsset } from "../features/assets/storage.js";
import type { CanvasDatabase } from "./index.js";
import { assetItems, canvasImages } from "./schema.js";

/** Preserve IDs and raw bytes from the first DSH image-only implementation. */
export async function adoptImageAssets(db: CanvasDatabase["db"]) {
  await db.transaction(
    async (tx) => {
      const rows = await tx.select().from(canvasImages).all();
      for (const row of rows) {
        if (
          await tx
            .select({ id: assetItems.id })
            .from(assetItems)
            .where(eq(assetItems.id, row.id))
            .get()
        )
          continue;
        await registerAsset(
          tx,
          { name: row.name, mime: row.mime, kind: "image", width: row.width, height: row.height },
          row.bytes,
          row,
        );
      }
    },
    { behavior: "immediate" },
  );
}
