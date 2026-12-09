import { asc, count, eq } from "drizzle-orm";
import type { CanvasDatabase } from "../../db/index.js";
import { canvasDocuments, canvases, canvasImages } from "../../db/schema.js";
export async function listCanvases(database: CanvasDatabase, currentId?: string) {
  const { rows, legacy } = await database.read(async (db) => ({
    rows: await db
      .select({ canvas: canvases, document: canvasDocuments.document })
      .from(canvases)
      .leftJoin(canvasDocuments, eq(canvasDocuments.canvasId, canvases.id))
      .orderBy(asc(canvases.createdAt))
      .all(),
    legacy: await db
      .select({ id: canvasImages.canvasId, count: count() })
      .from(canvasImages)
      .groupBy(canvasImages.canvasId)
      .all(),
  }));
  return {
    ok: true,
    data: {
      type: "canvases",
      currentCanvasId: currentId,
      canvases: rows.map(({ canvas, document }) => ({
        id: canvas.id,
        name: canvas.name,
        nodeCount: document?.nodes.length ?? legacy.find((row) => row.id === canvas.id)?.count ?? 0,
        updatedAt: canvas.updatedAt,
        isCurrent: canvas.id === currentId,
      })),
    },
  };
}
